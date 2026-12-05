// Shared number/currency formatting. Defaults to ৳ with en-IN grouping (lakh/crore) and true minus sign.
const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const MAX_AMOUNT = 1_000_000_000_000;
export const round2 = n => {
  n = Number(n) || 0;
  if (!Number.isFinite(n)) return n;
  return Math.sign(n) * Math.round(Number((Math.abs(n) * 100).toPrecision(15))) / 100 + 0;
};
export const fmt = (n, { sign = false, currency = '\u09F3' } = {}) => {
  n = Number(n);
  if (!Number.isFinite(n)) return '\u2013';
  n = round2(n); const a = nf.format(Math.abs(n));
  const c = currency ? `${currency} ` : '';
  if (sign) return `${n >= 0 ? '+' : '\u2212'} ${c}${a}`;
  return `${n < 0 ? '\u2212' : ''}${c}${a}`;
};
// Local calendar date YYYY-MM-DD. new Date().toISOString() is UTC: in Dhaka it is still *yesterday* between 00:00 and 06:00.
export const isoLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dateFromLocalParts = (year, monthIndex, day) => {
  const date = new Date(0);
  date.setFullYear(year, monthIndex, day);
  return date;
};
