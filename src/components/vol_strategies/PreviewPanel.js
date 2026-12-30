import React from 'react';
import {
  CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { inr, maxLossText, maxProfitText, num, pct, pnlClass, signedInr } from './format';

function Tile({ label, value, hint, tone }) {
  return (
    <div className={`vs-tile ${tone || ''}`}>
      <div className="lbl">{label}</div>
      <div className="val">{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function OrdersTable({ legs, showRole = true }) {
  return (
    <div className="vs-table-wrap">
      <table className="vs-table">
        <thead>
          <tr>
            <th>#</th><th>Action</th><th>Contract</th><th>Expiry</th><th className="r">Lots</th><th className="r">Qty</th>
            <th className="r">Price</th><th className="r">Value</th>{showRole && <th>Purpose</th>}
          </tr>
        </thead>
        <tbody>
          {legs.map((l) => (
            <tr key={`${l.step}-${l.symbol}`}>
              <td>{l.step}</td>
              <td><span className={`vs-side ${l.side}`}>{l.side}</span></td>
              <td>
                <div style={{ fontWeight: 600 }}>{l.symbol}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {l.instrument_type === 'FUTURE' ? 'Index future' : `${num(l.strike)} ${l.option_type}`}
                  {l.iv ? ` · IV ${pct(l.iv)}` : ''}
                </div>
              </td>
              <td>{l.expiry}</td>
              <td className="r">{l.lots ?? '—'}</td>
              <td className="r">{num(l.quantity)}</td>
              <td className="r">
                ₹{num(l.premium, 2)}
                {l.price_basis && l.price_basis !== 'ltp' && (
                  <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{l.price_basis} · LTP {num(l.ltp, 2)}</div>
                )}
              </td>
              <td className="r">{inr(l.premium * l.quantity)}</td>
              {showRole && <td style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{l.role || ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RiskSummary({ metrics, compact = false }) {
  const m = metrics || {};
  const credit = m.premium_type === 'credit';
  return (
    <div className="vs-tiles">
      <Tile label="Max profit" tone="good" value={maxProfitText(m)}
        hint={m.max_profit_unlimited ? 'Grows with a large move' : `After est. charges: ${inr(m.max_profit_after_charges)}`} />
      <Tile label="Max loss" tone="bad" value={maxLossText(m)}
        hint={m.max_loss_unlimited ? `Worst seen in ±range: ${inr(m.max_loss_in_range)}` : `Incl. est. charges: ${inr(m.max_loss_after_charges)}`} />
      <Tile label={credit ? 'Net credit (received)' : 'Net debit (paid)'} value={inr(m.net_premium)} tone={credit ? 'good' : 'warn'}
        hint="Buys at ask, sells at bid" />
      <Tile label="Est. charges" value={inr(m.charges_round_trip)} hint={`Entry ${inr(m.charges_entry)} · round trip incl. STT, GST`} />
      {!compact && <Tile label="Breakeven(s)" value={(m.breakevens || []).map((b) => num(b)).join(' / ') || '—'} hint="Index level at expiry" />}
      {!compact && <Tile label="Probability of profit" value={m.probability_of_profit != null ? pct(m.probability_of_profit, 0) : '—'} hint="From implied volatility" />}
      {!compact && m.expected_pnl_after_charges != null && (
        <Tile label="Expected P&L (the edge)" value={signedInr(m.expected_pnl_after_charges)}
          tone={m.expected_pnl_after_charges > 0 ? 'good' : 'bad'}
          hint={m.expected_pnl_rv != null
            ? `Avg. result after charges if the index moves like the last 20 days (${pct(m.realized_vol)}). At implied vol: ${signedInr(m.expected_pnl_iv)}`
            : 'After charges, at implied volatility (realized vol unavailable)'} />
      )}
      {!compact && <Tile label="Reward : Risk" value={m.reward_to_risk != null ? `${m.reward_to_risk} : 1` : '—'} />}
      <Tile label="Margin (approx.)" value={m.margin_required != null ? inr(m.margin_required) : '—'} hint={m.margin_source || 'Broker margin unavailable'} />
    </div>
  );
}

function PayoffChart({ metrics, spot }) {
  const data = metrics?.chart || [];
  if (!data.length) return null;
  const fmt = (v) => `${v < 0 ? '−' : ''}₹${Math.abs(v) >= 100000 ? `${(Math.abs(v) / 100000).toFixed(1)}L` : `${Math.round(Math.abs(v) / 1000)}k`}`;
  return (
    <div style={{ width: '100%', height: 300 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
          <CartesianGrid stroke="rgba(148,163,184,0.12)" />
          <XAxis dataKey="spot" type="number" domain={['dataMin', 'dataMax']} tick={{ fill: '#94a3b8', fontSize: 11 }}
            tickFormatter={(v) => Math.round(v)} />
          <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={fmt} width={64} />
          <Tooltip
            contentStyle={{ background: '#111827', border: '1px solid #334155', fontSize: 12 }}
            labelFormatter={(v) => `Index ${Math.round(v)}`}
            formatter={(v, name) => [signedInr(v), name]}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine y={0} stroke="#64748b" />
          <ReferenceLine x={spot} stroke="#3b82f6" strokeDasharray="4 4" label={{ value: 'Now', fill: '#3b82f6', fontSize: 11, position: 'top' }} />
          {(metrics.breakevens || []).map((b) => (
            <ReferenceLine key={b} x={b} stroke="#f59e0b" strokeDasharray="2 4" />
          ))}
          <Line type="monotone" dataKey="expiry" name={metrics.estimated ? 'At near expiry (est.)' : 'At expiry'} stroke="#10b981" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey="today" name="Today (theoretical)" stroke="#8b5cf6" dot={false} strokeWidth={1.5} strokeDasharray="5 4" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const GREEK_HELP = {
  delta: (g) => `Acts like ${num(Math.abs(g.delta_units))} units ${g.delta_units >= 0 ? 'long' : 'short'} the index (${num(g.delta_lots, 2)} lots).`,
  gamma: (g) => (g.gamma >= 0 ? 'Long gamma: big moves help you.' : 'Short gamma: big moves hurt you.'),
  theta: (g) => (g.theta_per_day >= 0 ? `You earn about ${inr(g.theta_per_day)} per day if the index doesn't move.` : `Time decay costs about ${inr(g.theta_per_day)} per day.`),
  vega: (g) => (g.vega_per_vol_pt >= 0 ? `Gains ${inr(g.vega_per_vol_pt)} for each +1 point of IV.` : `Loses ${inr(g.vega_per_vol_pt)} for each +1 point of IV.`),
};

export default function PreviewPanel({ preview }) {
  const m = preview.metrics;
  const g = m.greeks;
  return (
    <div>
      <div className="vs-section-title">Risk at a glance</div>
      <RiskSummary metrics={m} />

      <div className="vs-section-title">Orders that will be placed <span className="vs-chip">in this sequence</span></div>
      <OrdersTable legs={preview.legs} />
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
        Buy legs go first so protection is in place before anything is sold. All orders are MARKET orders; prices assume buys fill at the ask and sells at the bid.
      </div>

      <div className="vs-section-title">Payoff</div>
      <PayoffChart metrics={m} spot={preview.spot} />

      <div className="vs-builder" style={{ marginTop: 6 }}>
        <div>
          <div className="vs-section-title">What if the index moves?</div>
          <table className="vs-table">
            <thead><tr><th>Move</th><th className="r">Index</th><th className="r">P&amp;L at expiry</th></tr></thead>
            <tbody>
              {m.scenarios.map((s) => (
                <tr key={s.label}>
                  <td>{s.label}</td><td className="r">{num(s.spot)}</td>
                  <td className={`r ${pnlClass(s.pnl)}`} style={{ fontWeight: 600 }}>{signedInr(s.pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>1σ = ±{num(m.sigma_points)} pts, the move implied by option prices to {m.horizon_expiry}.</div>
        </div>
        <div>
          <div className="vs-section-title">Position Greeks (explained)</div>
          <div className="vs-greeks">
            <div className="vs-tile"><div className="lbl">Delta</div><div className="val">{num(g.delta_lots, 2)} lots</div><div className="hint">{GREEK_HELP.delta(g)}</div></div>
            <div className="vs-tile"><div className="lbl">Gamma</div><div className="val">{num(g.gamma, 4)}</div><div className="hint">{GREEK_HELP.gamma(g)}</div></div>
            <div className="vs-tile"><div className="lbl">Theta / day</div><div className={`val ${pnlClass(g.theta_per_day)}`}>{signedInr(g.theta_per_day)}</div><div className="hint">{GREEK_HELP.theta(g)}</div></div>
            <div className="vs-tile"><div className="lbl">Vega / vol pt</div><div className={`val ${pnlClass(g.vega_per_vol_pt)}`}>{signedInr(g.vega_per_vol_pt)}</div><div className="hint">{GREEK_HELP.vega(g)}</div></div>
          </div>
        </div>
      </div>

      {(preview.notes || []).length > 0 && (
        <>
          <div className="vs-section-title">Notes</div>
          {preview.notes.map((n) => <div key={n} className={`vs-note ${n.startsWith('⚠') ? 'warn' : ''}`}>{n}</div>)}
        </>
      )}
      {(preview.warnings || []).length > 0 && (
        <>
          <div className="vs-section-title">Warnings</div>
          {preview.warnings.map((w) => <div key={w} className={`vs-note ${w.startsWith('Unlimited') ? 'danger' : 'warn'}`}>{w}</div>)}
        </>
      )}
    </div>
  );
}
