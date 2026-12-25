const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export const inr = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : `₹${INR.format(Math.abs(Number(v)))}`);
export const signedInr = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}₹${INR.format(Math.abs(n))}`;
};
export const pct = (v, digits = 1) => (v === null || v === undefined ? '—' : `${(Number(v) * 100).toFixed(digits)}%`);
export const num = (v, digits = 0) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
export const pnlClass = (v) => (Number(v) > 0 ? 'pos' : Number(v) < 0 ? 'neg' : '');

export const maxProfitText = (m) => (m?.max_profit_unlimited ? 'Unlimited' : inr(m?.max_profit));
export const maxLossText = (m) => (m?.max_loss_unlimited ? 'Unlimited' : inr(m?.max_loss));

export const VERDICT_LABEL = { favorable: 'Favourable now', neutral: 'Neutral', unfavorable: 'Not favourable now' };

export const errorText = (e, fallback) => {
  const d = e?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (d && typeof d === 'object' && d.message) return d.message;
  if (e?.code === 'ECONNABORTED') return 'Request timed out. Check Positions before retrying.';
  return fallback;
};
