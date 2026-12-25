import React, { useCallback, useEffect, useState } from 'react';
import { fetchVolConcepts } from '../api';
import { errorText, inr, num, pct } from './vol_strategies/format';
import './vol_strategies/volStrategies.css';

const REFRESH_MS = 180000;
const LS_CAPITAL = 'volChecklist.capital';
const LS_RISK = 'volChecklist.riskPct';

const DECISION_STYLE = {
  SELL: { color: 'var(--accent-green)', bg: 'rgba(16,185,129,.12)' },
  SELL_SMALL: { color: 'var(--accent-yellow)', bg: 'rgba(245,158,11,.12)' },
  DONT_SELL: { color: 'var(--accent-red)', bg: 'rgba(239,68,68,.12)' },
};
const EDGE_LABEL = { edge: ['Edge', 'favorable'], marginal: ['Marginal', 'neutral'], no_edge: ['No edge', 'unfavorable'], unknown: ['Unknown', 'neutral'] };
const EVENT_LABEL = { clear: ['Clear', 'favorable'], caution: ['Overnight risk', 'neutral'], block: ['Event today', 'unfavorable'] };

function suggestLots(s, factor, capital, riskPct) {
  const budget = capital * (riskPct / 100);
  const byRisk = s.loss_at_stop_per_lot > 0 ? Math.floor(budget / s.loss_at_stop_per_lot) : 0;
  const byMargin = s.margin_per_lot > 0 ? Math.floor((capital * 0.9) / s.margin_per_lot) : null;
  const cap = byMargin == null ? byRisk : Math.min(byRisk, byMargin);
  return { budget, byRisk, byMargin, lots: Math.floor(cap * factor) };
}

function Step({ n, title, status, children }) {
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 10 }}>
      <div className="vs-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <b style={{ fontSize: 12.5 }}>{n} · {title}</b>
        {status && <span className={`vs-verdict ${status[1]}`}>● {status[0]}</span>}
      </div>
      {children}
    </div>
  );
}

function EventList({ label, items }) {
  if (!items?.length) return null;
  return (
    <div style={{ fontSize: 12, marginTop: 4 }}>
      <span style={{ color: 'var(--text-muted)' }}>{label}: </span>
      {items.map((e) => <span key={`${e.date}-${e.title}`} className="vs-chip" style={{ marginRight: 4 }}>{e.date.slice(5)} {e.time_ist || ''} {e.title}</span>)}
    </div>
  );
}

function IndexCard({ d, capital, riskPct }) {
  if (d.error) {
    return (
      <div className="card">
        <b>{d.symbol}</b>
        <div className="vs-note warn">{d.error}</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>The checklist refreshes automatically every 3 minutes.</div>
      </div>
    );
  }
  const dec = d.decision;
  const ds = DECISION_STYLE[dec.action];
  const s = d.sizing;
  const lots = suggestLots(s, dec.size_factor, capital, riskPct);
  return (
    <div className="card">
      <div className="vs-row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>{d.symbol} <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>{num(d.spot, 1)}</span></div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Expiry {d.expiry} · {num(d.days_to_expiry, 1)} days left</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Premium selling</div>
          <div style={{ fontWeight: 800, fontSize: 13, padding: '3px 10px', borderRadius: 6, color: ds.color, background: ds.bg }}>{dec.label}</div>
        </div>
      </div>
      {d.data_source === 'saved' && (
        <div className="vs-note warn">
          <b>Last saved prices ({new Date(d.data_as_of).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}).</b> {d.data_notice}
        </div>
      )}
      {dec.reasons?.length > 0 && (
        <ul className="vs-list" style={{ marginTop: 6 }}>{dec.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      )}

      <Step n="①" title="Volatility edge" status={EDGE_LABEL[d.edge.status]}>
        <div className="vs-tiles">
          <div className="vs-tile"><div className="lbl">Implied vol</div><div className="val">{pct(d.atm_iv)}</div><div className="hint">ATM, nearest expiry</div></div>
          <div className="vs-tile"><div className="lbl">Realized vol</div><div className="val">{pct(d.rv20)}</div><div className="hint">20d · 10d {pct(d.rv10)}</div></div>
          <div className={`vs-tile ${d.edge.status === 'edge' ? 'good' : d.edge.status === 'no_edge' ? 'bad' : 'warn'}`}><div className="lbl">IV ÷ realized</div><div className="val">{d.edge.iv_rv_ratio ?? '—'}</div><div className="hint">&gt;1.1 sell · &lt;0.9 don't</div></div>
          <div className="vs-tile"><div className="lbl">IV percentile</div><div className="val">{d.iv_percentile != null ? `${d.iv_percentile}` : '—'}</div>
            <div className="hint">{d.iv_rank != null ? `IV Rank ${d.iv_rank} · 1y ${pct(d.iv_low)}–${pct(d.iv_high)}` : `Building history (${d.history_days} days)`}</div></div>
        </div>
        <ul className="vs-list">{d.edge.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </Step>

      <Step n="②" title="Event-day rule" status={EVENT_LABEL[d.events.status]}>
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{d.events.message}</div>
        <EventList label="Today" items={d.events.today} />
        <EventList label="Overnight" items={d.events.overnight} />
        <EventList label="Watch (medium)" items={d.events.watch} />
      </Step>

      <Step n="③" title="Stop-loss & lot sizing (per lot)">
        <div className="vs-tiles">
          <div className="vs-tile"><div className="lbl">1σ daily move</div><div className="val">±{num(s.sigma_day_pts)} pts</div><div className="hint">{s.sigma_day_pct}% · to expiry ±{num(s.sigma_expiry_pts)}</div></div>
          <div className="vs-tile"><div className="lbl">Spot stop band</div><div className="val" style={{ fontSize: '0.98rem' }}>{num(s.stop_lower)} – {num(s.stop_upper)}</div><div className="hint">Exit if spot leaves ±1σ from entry</div></div>
          <div className="vs-tile good"><div className="lbl">Premium / lot</div><div className="val">{inr(s.credit_per_lot)}</div><div className="hint">ATM {num(s.atm_strike)} straddle · {s.lot_size} qty</div></div>
          <div className="vs-tile bad"><div className="lbl">Loss at stop / lot</div><div className="val">{inr(s.loss_at_stop_per_lot)}</div><div className="hint">Incl. slippage + {inr(s.charges_per_lot)} charges</div></div>
          <div className="vs-tile"><div className="lbl">Premium stop</div><div className="val">{num(s.premium_stop_pts, 1)} pts</div><div className="hint">Exit if straddle ≥ this (≈{s.premium_stop_pct}% above credit)</div></div>
          <div className="vs-tile"><div className="lbl">Margin / lot</div><div className="val">{s.margin_per_lot != null ? inr(s.margin_per_lot) : '—'}</div><div className="hint">Dhan, short straddle</div></div>
        </div>
        <div className="vs-note" style={{ marginTop: 10 }}>
          <b style={{ fontSize: 14 }}>Suggested: {lots.lots} lot{lots.lots === 1 ? '' : 's'}</b>
          <div style={{ marginTop: 3 }}>
            Risk budget {inr(lots.budget)} ({riskPct}% of {inr(capital)}) ÷ {inr(s.loss_at_stop_per_lot)} per lot = <b>{lots.byRisk}</b>
            {lots.byMargin != null && <> · margin allows <b>{lots.byMargin}</b></>}
            {' '}× size factor <b>{dec.size_factor}</b>{dec.size_factor === 0 ? ' (no trade)' : dec.size_factor < 1 ? ' (half size)' : ''}.
          </div>
        </div>
      </Step>
    </div>
  );
}

/**
 * Home-page volatility checklist (Natenberg): edge filter, event-day rule and
 * volatility-based stop / sizing for NIFTY and SENSEX. Informational only.
 */
export default function VolChecklistPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [capital, setCapital] = useState(() => Number(localStorage.getItem(LS_CAPITAL)) || 500000);
  const [riskPct, setRiskPct] = useState(() => Number(localStorage.getItem(LS_RISK)) || 1);

  const load = useCallback(async () => {
    try { setData((await fetchVolConcepts()).data); setError(''); } catch (e) { setError(errorText(e, 'Volatility checklist unavailable.')); }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => { localStorage.setItem(LS_CAPITAL, String(capital)); }, [capital]);
  useEffect(() => { localStorage.setItem(LS_RISK, String(riskPct)); }, [riskPct]);

  return (
    <div>
      <div className="vs-row" style={{ justifyContent: 'space-between', marginBottom: 10, gap: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {data ? <>Session {data.session_date}{!data.market_open_today && ' (market closed today — using last prices)'} · updated {new Date(data.generated_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</> : 'Loading live option chains…'}
        </div>
        <div className="vs-row" style={{ gap: 10 }}>
          <label className="vs-field" style={{ gridAutoFlow: 'column', alignItems: 'center', gap: 6 }}>
            <span>Capital ₹</span>
            <input type="number" min={10000} step={10000} value={capital} style={{ width: 120 }}
              onChange={(e) => setCapital(Math.max(0, Number(e.target.value) || 0))} />
          </label>
          <label className="vs-field" style={{ gridAutoFlow: 'column', alignItems: 'center', gap: 6 }}>
            <span>Risk % / trade</span>
            <input type="number" min={0.1} max={5} step={0.1} value={riskPct} style={{ width: 70 }}
              onChange={(e) => setRiskPct(Math.min(5, Math.max(0.1, Number(e.target.value) || 1)))} />
          </label>
          <button type="button" className="vs-btn" onClick={() => { setLoading(true); load(); }} disabled={loading}>{loading ? 'Loading…' : '↻'}</button>
        </div>
      </div>
      {error && <div className="vs-note danger" style={{ marginBottom: 10 }}>{error}</div>}
      {data && (
        <div className="grid grid-2">
          {['NIFTY', 'SENSEX'].map((sym) => data.symbols[sym] && (
            <IndexCard key={sym} d={data.symbols[sym]} capital={capital} riskPct={riskPct} />
          ))}
        </div>
      )}
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
        Reference position: 1 short ATM straddle per lot. Stop = index moving 1σ (one day's expected move) from entry. Guidance only — you decide.
      </div>
    </div>
  );
}
