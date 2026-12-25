import React, { useState } from 'react';
import { placeGammaHedge, previewGammaHedge } from '../../api';
import ConfirmModal from './ConfirmModal';
import { errorText, inr, maxLossText, maxProfitText, num, pnlClass, signedInr } from './format';

const MODE_CHIP = { simulate: ['Simulated', 'blue'], live: ['Live', 'gold'], paper: ['Paper', 'purple'] };

function HedgePanel({ exec, systemPaper, onUpdated }) {
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState(null);

  const check = async () => {
    setBusy(true); setError('');
    try { setPlan((await previewGammaHedge(exec.id)).data); } catch (e) { setError(errorText(e, 'Could not compute hedge.')); }
    setBusy(false);
  };
  const place = async () => {
    setBusy(true); setError('');
    try {
      const r = (await placeGammaHedge({ execution_id: exec.id, confirm: true, expected_side: plan.order.side, expected_lots: plan.order.lots })).data;
      setResult({ complete: r.hedge.complete, results: [{ step: 1, side: r.hedge.side, quantity: r.hedge.quantity, symbol: r.hedge.symbol, status: r.hedge.status, order_id: r.hedge.order_id, message: r.hedge.message }] });
      onUpdated();
    } catch (e) {
      const detail = e?.response?.data?.detail;
      if (detail?.plan) setPlan(detail.plan);
      setError(errorText(e, 'Hedge order failed.'));
    }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: 10, padding: 10, background: 'var(--bg-secondary)', borderRadius: 8 }}>
      <div className="vs-row" style={{ justifyContent: 'space-between' }}>
        <b style={{ fontSize: 12.5 }}>Delta hedge</b>
        <button type="button" className="vs-btn" onClick={check} disabled={busy}>{busy && !confirming ? 'Checking…' : 'Check hedge'}</button>
      </div>
      {error && !confirming && <div className="vs-note danger">{error}</div>}
      {plan && (
        <>
          <div className="vs-tiles" style={{ marginTop: 8 }}>
            <div className="vs-tile"><div className="lbl">Net delta</div><div className="val">{num(plan.net_delta_lots, 2)} lots</div><div className="hint">Band ±{plan.band_lots} lots</div></div>
            <div className="vs-tile"><div className="lbl">Futures held</div><div className="val">{num(plan.futures_qty)}</div><div className="hint">{plan.future_symbol} @ {num(plan.future_ltp, 1)}</div></div>
            <div className={`vs-tile ${plan.mtm_pnl >= 0 ? 'good' : 'bad'}`}><div className="lbl">Position P&amp;L (MTM)</div><div className="val">{signedInr(plan.mtm_pnl)}</div></div>
          </div>
          <div className={`vs-note ${plan.order ? 'warn' : ''}`}>{plan.message}</div>
          {plan.order && (
            <button type="button" className="vs-btn primary" style={{ marginTop: 8 }} onClick={() => { setResult(null); setConfirming(true); }}>
              Review hedge order
            </button>
          )}
        </>
      )}
      {(exec.hedges || []).length > 0 && (
        <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-secondary)' }}>
          Hedges: {exec.hedges.map((h) => `${h.side} ${h.lots} lot @ ${num(h.price, 1)} (${h.status})`).join(' · ')}
        </div>
      )}
      {confirming && plan?.order && (
        <ConfirmModal
          title="Confirm delta hedge"
          legs={[plan.order]}
          metrics={null}
          mode={exec.mode === 'simulate' ? 'simulate' : 'live'}
          systemPaper={systemPaper || exec.mode === 'paper'}
          accountName={exec.account_name}
          busy={busy}
          error={error}
          result={result}
          confirmLabel="Place hedge"
          onConfirm={place}
          onClose={() => { setConfirming(false); setResult(null); if (result) check(); }}
        />
      )}
    </div>
  );
}

export default function ExecutionsPanel({ executions, systemPaper, onUpdated }) {
  if (!executions.length) {
    return <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '10px 0' }}>No trades yet. Simulated and live trades from this page appear here.</div>;
  }
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {executions.map((x) => {
        const [label, color] = MODE_CHIP[x.mode] || [x.mode, ''];
        const m = x.metrics || {};
        return (
          <div key={x.id} className="vs-tile" style={{ padding: 12 }}>
            <div className="vs-row" style={{ justifyContent: 'space-between' }}>
              <div className="vs-row">
                <b>{x.strategy_name}</b>
                <span className="vs-chip">{x.symbol}</span>
                <span className={`vs-chip ${color}`}>{label}</span>
                <span className={`vs-verdict ${x.complete ? 'favorable' : 'unfavorable'}`}>{x.complete ? 'All legs placed' : 'Incomplete'}</span>
              </div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {new Date(x.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                {x.account_name ? ` · ${x.account_name}` : ''}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
              {x.legs.map((l) => `${l.side} ${l.quantity} ${l.symbol} @ ${num(l.premium, 2)}`).join(' · ')}
            </div>
            <div className="vs-row" style={{ marginTop: 6, fontSize: 12 }}>
              <span>Max profit <b className="pos">{maxProfitText(m)}</b></span>
              <span>· Max loss <b className="neg">{maxLossText(m)}</b></span>
              <span>· {m.premium_type === 'credit' ? 'Credit' : 'Debit'} <b className={pnlClass(m.premium_type === 'credit' ? 1 : -1)}>{inr(m.net_premium)}</b></span>
              <span>· Spot at entry {num(x.spot_at_entry, 1)}</span>
            </div>
            {x.strategy === 'gamma_scalp' && x.complete && <HedgePanel exec={x} systemPaper={systemPaper} onUpdated={onUpdated} />}
          </div>
        );
      })}
    </div>
  );
}
