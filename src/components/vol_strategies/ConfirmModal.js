import React, { useState } from 'react';
import { OrdersTable, RiskSummary } from './PreviewPanel';
import { maxLossText } from './format';

const OK = new Set(['COMPLETE', 'SIMULATED', 'OPEN', 'PENDING']);

export function ResultsTable({ results }) {
  return (
    <table className="vs-table">
      <thead><tr><th>#</th><th>Order</th><th>Status</th><th>Order id</th><th>Message</th></tr></thead>
      <tbody>
        {results.map((r, i) => (
          <tr key={`${r.symbol}-${i}`}>
            <td>{r.step ?? i + 1}</td>
            <td><span className={`vs-side ${r.side}`}>{r.side}</span> {r.quantity} × {r.symbol}</td>
            <td style={{ fontWeight: 700, color: OK.has(r.status) ? 'var(--accent-green)' : 'var(--accent-red)' }}>{r.status}</td>
            <td style={{ fontSize: 11 }}>{r.order_id || '—'}</td>
            <td style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{r.message || ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Final confirmation before any order is sent. Shows every order, max profit and
 * max loss, and requires an explicit acknowledgement of the loss.
 */
export default function ConfirmModal({
  title, legs, metrics, mode, systemPaper, accountName, busy, error, result, onConfirm, onClose, confirmLabel,
}) {
  const [ack, setAck] = useState(false);
  const live = mode === 'live';
  const banner = !live ? 'sim' : systemPaper ? 'paper' : 'live';
  const bannerText = !live
    ? 'SIMULATION — nothing will be sent to the broker. The trade is recorded so you can track it.'
    : systemPaper
      ? `PAPER MODE — the system is in paper trading, so the broker will simulate these orders (account: ${accountName}).`
      : `LIVE ORDERS — real money. ${legs.length} market order(s) will be sent to ${accountName}.`;
  const unlimited = metrics?.max_loss_unlimited;
  const lossText = maxLossText(metrics);

  return (
    <div className="vs-modal-backdrop" role="dialog" aria-modal="true">
      <div className="vs-modal">
        <h3>{title}</h3>
        <div className="vs-sub">Check every order below. Nothing is placed until you press the button.</div>
        <div className={`vs-banner ${banner}`}>{bannerText}</div>

        {!result && (
          <>
            {metrics && <RiskSummary metrics={metrics} compact />}
            <div className="vs-section-title">Orders ({legs.length})</div>
            <OrdersTable legs={legs} showRole={false} />
            {metrics && (
              <label className="vs-check">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                <span>
                  {unlimited
                    ? <>I understand this position has <b style={{ color: 'var(--accent-red)' }}>UNLIMITED / very large loss</b> potential and I will manage it with a stop.</>
                    : <>I understand I can lose up to <b style={{ color: 'var(--accent-red)' }}>{lossText}</b> on this trade.</>}
                </span>
              </label>
            )}
            {error && <div className="vs-note danger">{error}</div>}
            <div className="vs-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="vs-btn" onClick={onClose} disabled={busy}>Cancel</button>
              <button
                type="button"
                className={`vs-btn ${live && !systemPaper ? 'danger' : 'primary'}`}
                disabled={busy || (metrics && !ack)}
                onClick={onConfirm}
              >
                {busy ? 'Placing…' : confirmLabel || (live ? `Place ${legs.length} order(s)` : 'Run simulation')}
              </button>
            </div>
          </>
        )}

        {result && (
          <>
            <div className={`vs-note ${result.complete ? '' : 'danger'}`}>
              {result.complete
                ? 'All orders were accepted.'
                : 'The order sequence stopped before completion. Some legs may be open — check the Positions page and close any unwanted leg.'}
            </div>
            <div className="vs-section-title">Order results</div>
            <ResultsTable results={result.results} />
            <div className="vs-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="vs-btn primary" onClick={onClose}>Done</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
