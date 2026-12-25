import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchMarketEvents } from '../api';

const REFRESH_MS = 5 * 60 * 1000;

const IMPACT_COLOR = {
  high: 'var(--accent-red)',
  medium: 'var(--accent-yellow)',
  low: 'var(--text-muted)',
};

const CATEGORY_LABEL = {
  rbi: 'RBI',
  budget: 'Budget',
  fed: 'Fed',
  macro: 'Macro',
  results: 'Results',
  holiday: 'Holiday',
  custom: 'Event',
};

const REGION_LABEL = { IN: 'India', US: 'US', GLOBAL: 'Global' };

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'high', label: 'High impact', test: e => e.impact === 'high' },
  { key: 'in', label: 'India', test: e => e.country === 'IN' && e.category !== 'results' },
  { key: 'us', label: 'US', test: e => e.country === 'US' },
  { key: 'results', label: 'Results', test: e => e.category === 'results' },
];

const SOURCE_LABEL = {
  us_data: 'US data',
  results: 'NSE results',
  holidays: 'NSE holidays',
  news: 'News feeds',
};

function istToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function dayLabel(iso) {
  const today = istToday();
  const d = new Date(`${iso}T00:00:00`);
  const t = new Date(`${today}T00:00:00`);
  const diff = Math.round((d - t) / 86400000);
  const text = d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });
  if (diff === 0) return `Today · ${text}`;
  if (diff === 1) return `Tomorrow · ${text}`;
  return text;
}

function timeAgo(iso) {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.round(hrs / 24)}d ago`;
}

function Chip({ children, color = 'var(--text-secondary)', bg = 'rgba(148,163,184,0.12)' }) {
  return (
    <span style={{
      fontSize: '0.62rem', fontWeight: 700, padding: '1px 6px', borderRadius: 4,
      color, background: bg, whiteSpace: 'nowrap',
    }}
    >
      {children}
    </span>
  );
}

function EventsCard({ events, loading }) {
  const [filter, setFilter] = useState('all');
  const grouped = useMemo(() => {
    const test = (FILTERS.find(f => f.key === filter) || FILTERS[0]).test;
    const out = [];
    events.filter(test).forEach(e => {
      const last = out[out.length - 1];
      if (last && last.date === e.date) last.items.push(e);
      else out.push({ date: e.date, items: [e] });
    });
    return out;
  }, [events, filter]);

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div className="card-title">Upcoming Events</div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {FILTERS.map(f => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`tab-btn ${filter === f.key ? 'active' : ''}`}
              style={{ padding: '3px 9px', fontSize: '0.68rem' }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ overflowY: 'auto', maxHeight: 440, paddingRight: 4 }}>
        {loading && !events.length && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading events…</div>}
        {!loading && !grouped.length && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '16px 0', textAlign: 'center' }}>
            No events in this window
          </div>
        )}
        {grouped.map(group => (
          <div key={group.date} style={{ marginBottom: 12 }}>
            <div style={{
              fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase',
              letterSpacing: 0.4, marginBottom: 6, borderBottom: '1px solid var(--border)', paddingBottom: 4,
            }}
            >
              {dayLabel(group.date)}
            </div>
            {group.items.map(e => (
              <div
                key={`${e.date}-${e.time_ist}-${e.title}`}
                style={{ display: 'grid', gridTemplateColumns: '10px 44px 1fr', gap: 8, alignItems: 'start', padding: '5px 0' }}
              >
                <span
                  title={`${e.impact} impact`}
                  style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 5, background: IMPACT_COLOR[e.impact] || 'var(--text-muted)' }}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums', paddingTop: 1 }}>
                  {e.time_ist || '—'}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{e.title}</span>
                    <Chip>{e.country}</Chip>
                    <Chip>{CATEGORY_LABEL[e.category] || e.category}</Chip>
                  </div>
                  {e.detail && (
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>{e.detail}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', marginTop: 6 }}>
        Times in IST. US data covers the current week only.
      </div>
    </div>
  );
}

function NewsCard({ news, loading }) {
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="card-title" style={{ marginBottom: 10 }}>Top Market News</div>
      <div style={{ overflowY: 'auto', maxHeight: 460, paddingRight: 4 }}>
        {loading && !news.length && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Loading news…</div>}
        {!loading && !news.length && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '16px 0', textAlign: 'center' }}>
            No market-moving headlines in the last 24h
          </div>
        )}
        {news.map(n => (
          <div key={n.link || n.title} style={{ padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
            <a
              href={n.link}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--text-primary)', fontSize: '0.8rem', fontWeight: 600, textDecoration: 'none', lineHeight: 1.35 }}
            >
              {n.title}
            </a>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
              <Chip
                color={n.region === 'US' ? 'var(--accent-blue)' : n.region === 'GLOBAL' ? 'var(--accent-purple)' : 'var(--accent-green)'}
                bg="rgba(255,255,255,0.05)"
              >
                {REGION_LABEL[n.region] || n.region}
              </Chip>
              {(n.tags || []).filter(t => t !== REGION_LABEL[n.region]).slice(0, 3).map(t => <Chip key={t}>{t}</Chip>)}
              <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                {n.source}{n.published_at ? ` · ${timeAgo(n.published_at)}` : ''}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Home-screen panel: upcoming market-moving events (RBI, Budget, FOMC,
 * India/US macro data, NIFTY 50 results, NSE holidays) + top news.
 */
function MarketEventsPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetchMarketEvents(30, 12);
      setData(res.data || null);
      setError('');
    } catch {
      setError('Could not load events & news.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const failed = Object.entries(data?.sources || {})
    .filter(([, s]) => s && s.ok === false)
    .map(([k]) => SOURCE_LABEL[k] || k);

  return (
    <>
      {(error || failed.length > 0) && (
        <div style={{ fontSize: 11, color: 'var(--accent-yellow)', marginBottom: 8 }}>
          {error || `Unavailable right now: ${failed.join(', ')}`}
        </div>
      )}
      <div className="grid grid-2">
        <EventsCard events={data?.events || []} loading={loading} />
        <NewsCard news={data?.news || []} loading={loading} />
      </div>
    </>
  );
}

export default MarketEventsPanel;
