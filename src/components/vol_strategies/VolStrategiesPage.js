import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchBrokerAccounts, fetchVolCatalog, fetchVolExecutions, fetchVolMarket, placeVolStrategy, previewVolStrategy,
} from '../../api';
import ConfirmModal from './ConfirmModal';
import ExecutionsPanel from './ExecutionsPanel';
import PreviewPanel from './PreviewPanel';
import { VERDICT_LABEL, errorText, num, pct } from './format';
import './volStrategies.css';

const MARKET_REFRESH_MS = 120000;

function defaultsFor(strategy) {
  const out = {};
  (strategy?.params || []).forEach((p) => { out[p.key] = p.default; });
  return out;
}

function ratioInfo(r) {
  if (r == null) return { tone: '', text: 'Realized volatility unavailable' };
  if (r >= 1.1) return { tone: 'good', text: 'Options are expensive vs actual movement → selling premium has an edge' };
  if (r <= 0.9) return { tone: 'warn', text: 'Options are cheap vs actual movement → buying volatility has an edge' };
  return { tone: '', text: 'Options are fairly priced vs actual movement' };
}

function MarketContext({ market }) {
  const ri = ratioInfo(market.iv_rv_ratio);
  const term = market.next_atm_iv != null ? (market.atm_iv - market.next_atm_iv) * 100 : null;
  return (
    <div className="card">
      {market.data_source === 'saved' && (
        <div className="vs-note warn" style={{ marginTop: 0, marginBottom: 10 }}>
          <b>Last saved prices ({new Date(market.data_as_of).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}).</b> {market.data_notice}
        </div>
      )}
      <div className="vs-tiles">
        <div className="vs-tile"><div className="lbl">{market.symbol} spot</div><div className="val">{num(market.spot, 1)}</div><div className="hint">ATM strike {num(market.atm_strike)}</div></div>
        <div className="vs-tile"><div className="lbl">Expiry</div><div className="val">{market.expiry}</div><div className="hint">{num(market.days_to_expiry, 1)} days left · next {market.next_expiry || '—'}</div></div>
        <div className="vs-tile"><div className="lbl">Implied vol (ATM)</div><div className="val">{pct(market.atm_iv)}</div><div className="hint">What option prices expect</div></div>
        <div className="vs-tile"><div className="lbl">Realized vol (20d)</div><div className="val">{pct(market.rv20)}</div><div className="hint">10d: {pct(market.rv10)} · what actually happened</div></div>
        <div className={`vs-tile ${ri.tone}`}><div className="lbl">IV ÷ realized</div><div className="val">{market.iv_rv_ratio ?? '—'}</div><div className="hint">{ri.text}</div></div>
        <div className="vs-tile"><div className="lbl">Expected move (1σ)</div><div className="val">±{num(market.sigma_points)} pts</div><div className="hint">≈68% chance expiry lands inside</div></div>
        <div className="vs-tile"><div className="lbl">Put skew</div><div className="val">{market.skew?.skew_vol_pts != null ? `${market.skew.skew_vol_pts > 0 ? '+' : ''}${market.skew.skew_vol_pts} pts` : '—'}</div><div className="hint">OTM put IV minus OTM call IV</div></div>
        <div className="vs-tile"><div className="lbl">Term structure</div><div className="val">{term != null ? `${term > 0 ? '+' : ''}${term.toFixed(1)} pts` : '—'}</div><div className="hint">Near minus next-expiry IV</div></div>
      </div>
      <div style={{ marginTop: 10, fontSize: 12 }}>
        <b>Events before expiry: </b>
        {market.events.length === 0 && <span style={{ color: 'var(--text-muted)' }}>none scheduled</span>}
        <span className="vs-row" style={{ display: 'inline-flex', marginLeft: 4 }}>
          {market.events.map((e) => (
            <span key={`${e.date}-${e.title}`} className={`vs-chip ${e.impact === 'high' ? 'gold' : ''}`}>{e.date.slice(5)} {e.title}</span>
          ))}
        </span>
      </div>
      <div className="vs-note" style={{ marginTop: 10 }}>
        Natenberg's rule: <b>sell volatility</b> when implied volatility is above what the market actually delivers, <b>buy volatility</b> when it is below — and always know your maximum loss before you trade.
      </div>
    </div>
  );
}

function RecommendationBanner({ rec, onUse, busy }) {
  if (!rec) return null;
  const strong = !rec.no_edge;
  return (
    <div className="card" style={{ borderLeft: `4px solid ${strong ? 'var(--accent-green)' : 'var(--accent-yellow)'}`, marginBottom: 12 }}>
      <div className="vs-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--text-muted)', fontWeight: 700 }}>
            ★ Best for today's market
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, margin: '4px 0 6px' }}>{rec.headline}</div>
          <ul className="vs-list" style={{ marginTop: 0 }}>
            {rec.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
          {(rec.cautions || []).map((c) => <div key={c} className="vs-note warn">{c}</div>)}
          <div className="vs-row" style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-muted)' }}>
            Ranking:
            {rec.ranking.map((r, i) => (
              <span key={r.id} className={`vs-verdict ${r.verdict}`}>{i + 1}. {r.name} · {Math.round(r.score)}</span>
            ))}
          </div>
        </div>
        <button type="button" className={`vs-btn ${strong ? 'success' : ''}`} disabled={busy}
          onClick={() => onUse(rec.strategy || rec.fallback, rec.params)}>
          {strong ? 'Use this strategy' : 'Preview best available (small size)'}
        </button>
      </div>
    </div>
  );
}

function StrategyCard({ s, signal, selected, onSelect, best }) {
  return (
    <button type="button" className={`vs-card ${selected ? 'selected' : ''}`} onClick={onSelect}>
      <div className="vs-row" style={{ justifyContent: 'space-between' }}>
        <h3>{s.name}</h3>
        <span className="vs-row">
          {best && <span className="vs-chip gold">★ Best today</span>}
          <span className={`vs-chip ${s.rank.startsWith('Best') ? 'gold' : s.rank.startsWith('Better') ? 'blue' : ''}`}>{s.rank}</span>
        </span>
      </div>
      <div className="vs-row">
        <span className="vs-chip purple">{s.view}</span>
        <span className={`vs-chip ${s.risk.startsWith('Defined') ? 'blue' : ''}`}>Risk: {s.risk}</span>
      </div>
      <p>{s.tagline}</p>
      {signal && (
        <div>
          <span className={`vs-verdict ${signal.verdict}`}>● {VERDICT_LABEL[signal.verdict]}</span>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{signal.reasons[signal.reasons.length - 1]}</div>
        </div>
      )}
    </button>
  );
}

function ParamField({ p, value, onChange }) {
  return (
    <label className="vs-field">
      <span>{p.label}</span>
      {p.type === 'select' ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input
          type="number" value={value} min={p.min} max={p.max} step={p.step || 1}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        />
      )}
      {p.help && <small>{p.help}</small>}
    </label>
  );
}

export default function VolStrategiesPage() {
  const [symbol, setSymbol] = useState('NIFTY');
  const [catalog, setCatalog] = useState([]);
  const [market, setMarket] = useState(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketError, setMarketError] = useState('');
  const [selectedId, setSelectedId] = useState('iron_fly');
  const [paramsById, setParamsById] = useState({});
  const [preview, setPreview] = useState(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [mode, setMode] = useState('simulate');
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState('');
  const [placeResult, setPlaceResult] = useState(null);
  const [executions, setExecutions] = useState([]);

  const selected = useMemo(() => catalog.find((s) => s.id === selectedId), [catalog, selectedId]);
  const params = paramsById[selectedId] || defaultsFor(selected);

  const loadMarket = useCallback(async () => {
    setMarketBusy(true);
    try { setMarket((await fetchVolMarket(symbol)).data); setMarketError(''); } catch (e) { setMarketError(errorText(e, 'Market data unavailable.')); }
    setMarketBusy(false);
  }, [symbol]);

  const loadExecutions = useCallback(async () => {
    try { setExecutions((await fetchVolExecutions()).data.executions || []); } catch { /* non-critical */ }
  }, []);

  useEffect(() => {
    fetchVolCatalog().then((r) => setCatalog(r.data.strategies || [])).catch(() => setMarketError('Could not load strategies.'));
    fetchBrokerAccounts().then((r) => {
      const list = (r.data?.accounts || []).filter((a) => a.is_active);
      setAccounts(list);
      setAccountId(String(list.find((a) => a.is_primary)?.id || list[0]?.id || ''));
    }).catch(() => {});
    loadExecutions();
  }, [loadExecutions]);

  useEffect(() => {
    setMarket(null);
    setPreview(null);
    loadMarket();
    const id = setInterval(loadMarket, MARKET_REFRESH_MS);
    return () => clearInterval(id);
  }, [loadMarket]);

  const setParam = (key, value) => {
    setParamsById((prev) => ({ ...prev, [selectedId]: { ...params, [key]: value } }));
    setPreview(null);
  };

  const selectStrategy = (id) => { setSelectedId(id); setPreview(null); setPreviewError(''); };

  const runPreview = async (strategyId = selectedId, p = params) => {
    setPreviewBusy(true); setPreviewError('');
    try { setPreview((await previewVolStrategy({ strategy: strategyId, symbol, params: p })).data); } catch (e) { setPreview(null); setPreviewError(errorText(e, 'Preview failed.')); }
    setPreviewBusy(false);
  };

  const useRecommendation = (id, p) => {
    setSelectedId(id);
    setParamsById((prev) => ({ ...prev, [id]: { ...p } }));
    setPreview(null);
    runPreview(id, p);
  };

  const account = accounts.find((a) => String(a.id) === String(accountId));
  const canPlace = preview && preview.data_source !== 'saved' && (mode === 'simulate' || accountId);

  const place = async () => {
    setPlacing(true); setPlaceError('');
    const m = preview.metrics;
    try {
      const r = (await placeVolStrategy({
        strategy: preview.strategy, symbol: preview.symbol, params: preview.params, mode,
        account_id: mode === 'live' ? Number(accountId) : null, confirm: true, fingerprint: preview.fingerprint,
        accepted_max_loss: m.max_loss_unlimited ? null : m.max_loss, accepted_unlimited_loss: m.max_loss_unlimited,
      })).data;
      setPlaceResult({ complete: r.execution.complete, results: r.execution.results });
      loadExecutions();
    } catch (e) {
      const updated = e?.response?.data?.detail?.preview;
      if (updated) setPreview(updated);
      setPlaceError(errorText(e, 'Order placement failed.'));
    }
    setPlacing(false);
  };

  const signal = market?.signals?.[selectedId];
  const visibleParams = (selected?.params || []).filter((p) => !p.show_if || Object.entries(p.show_if).every(([k, v]) => params[k] === v));

  return (
    <section className="section" style={{ marginTop: 4 }}>
      <div className="vs-header">
        <div>
          <h2>Volatility Strategies</h2>
          <div className="vs-sub">Six strategies from Sheldon Natenberg's <i>Option Volatility &amp; Pricing</i>. Every trade is previewed with exact orders, max profit and max loss before anything is placed.</div>
        </div>
        <div className="vs-controls">
          <div className="vs-seg">
            {['NIFTY', 'SENSEX'].map((s) => (
              <button key={s} type="button" className={symbol === s ? 'active' : ''} onClick={() => setSymbol(s)}>{s}</button>
            ))}
          </div>
          <button type="button" className="vs-btn" onClick={loadMarket} disabled={marketBusy}>{marketBusy ? 'Loading…' : '↻ Refresh'}</button>
        </div>
      </div>

      {marketError && <div className="vs-note danger" style={{ marginBottom: 10 }}>{marketError}</div>}
      {market ? <MarketContext market={market} /> : !marketError && <div className="card" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Loading live option chain…</div>}

      <div className="vs-section-title" style={{ fontSize: 14 }}>1 · Choose a strategy</div>
      <RecommendationBanner rec={market?.recommendation} onUse={useRecommendation} busy={previewBusy} />
      <div className="vs-cards">
        {catalog.map((s) => (
          <StrategyCard key={s.id} s={s} signal={market?.signals?.[s.id]} selected={s.id === selectedId}
            best={market?.recommendation?.strategy === s.id} onSelect={() => selectStrategy(s.id)} />
        ))}
      </div>

      {selected && (
        <>
          <div className="vs-section-title" style={{ fontSize: 14 }}>2 · Set it up — {selected.name}</div>
          <div className="vs-builder">
            <div className="card">
              <div className="card-title">How it works</div>
              <ul className="vs-list">{selected.how.map((h) => <li key={h}>{h}</li>)}</ul>
              <div style={{ marginTop: 10, fontSize: 12.5 }}><b className="pos">Use when:</b> <span style={{ color: 'var(--text-secondary)' }}>{selected.when}</span></div>
              <div style={{ marginTop: 6, fontSize: 12.5 }}><b className="neg">Avoid when:</b> <span style={{ color: 'var(--text-secondary)' }}>{selected.avoid}</span></div>
              {signal && (
                <div style={{ marginTop: 12 }}>
                  <span className={`vs-verdict ${signal.verdict}`}>● {VERDICT_LABEL[signal.verdict]}</span>
                  <ul className="vs-list">{signal.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              )}
            </div>
            <div className="card">
              <div className="card-title">Settings</div>
              <div className="vs-form" style={{ marginTop: 10 }}>
                {visibleParams.map((p) => <ParamField key={p.key} p={p} value={params[p.key] ?? ''} onChange={(v) => setParam(p.key, v)} />)}
              </div>
              <button type="button" className="vs-btn primary" style={{ marginTop: 14, width: '100%' }} onClick={() => runPreview()} disabled={previewBusy || !market}>
                {previewBusy ? 'Building preview from live prices…' : 'Preview orders, max profit & max loss'}
              </button>
              {previewError && <div className="vs-note danger">{previewError}</div>}
            </div>
          </div>
        </>
      )}

      {preview && (
        <>
          <div className="vs-section-title" style={{ fontSize: 14 }}>3 · Review — {preview.strategy_name} on {preview.symbol}</div>
          <div className="card">
            <PreviewPanel preview={preview} />
            <div className="vs-section-title">4 · Place</div>
            <div className="vs-row" style={{ gap: 12, alignItems: 'flex-end' }}>
              <div className="vs-field">
                <span>Mode</span>
                <div className="vs-seg">
                  <button type="button" className={mode === 'simulate' ? 'active' : ''} onClick={() => setMode('simulate')}>Simulate</button>
                  <button type="button" className={mode === 'live' ? 'active' : ''} onClick={() => setMode('live')}>Live orders</button>
                </div>
              </div>
              {mode === 'live' && (
                <label className="vs-field" style={{ minWidth: 220 }}>
                  <span>Trade account</span>
                  <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    <option value="">Select account</option>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({String(a.broker).toUpperCase()})</option>)}
                  </select>
                </label>
              )}
              <button type="button" className={`vs-btn ${mode === 'live' ? 'danger' : 'primary'}`} disabled={!canPlace}
                onClick={() => { setPlaceError(''); setPlaceResult(null); setConfirmOpen(true); }}>
                {mode === 'live' ? 'Review & place live orders' : 'Review & simulate'}
              </button>
            </div>
            {mode === 'live' && preview.system_paper_trading && (
              <div className="vs-note warn">The system is in PAPER mode — the broker will simulate these orders.</div>
            )}
          </div>
        </>
      )}

      <div className="vs-section-title" style={{ fontSize: 14 }}>My vol-strategy trades</div>
      <div className="card"><ExecutionsPanel executions={executions} systemPaper={market?.system_paper_trading} onUpdated={loadExecutions} /></div>

      {confirmOpen && preview && (
        <ConfirmModal
          key={`${preview.fingerprint}-${preview.metrics.max_loss}`}
          title={`Confirm ${preview.strategy_name} — ${preview.symbol}`}
          legs={preview.legs}
          metrics={preview.metrics}
          mode={mode}
          systemPaper={preview.system_paper_trading}
          accountName={account ? `${account.name} (${String(account.broker).toUpperCase()})` : '—'}
          busy={placing}
          error={placeError}
          result={placeResult}
          onConfirm={place}
          onClose={() => { setConfirmOpen(false); setPlaceResult(null); setPlaceError(''); }}
        />
      )}
    </section>
  );
}
