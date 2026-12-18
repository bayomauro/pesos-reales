// Utilidades de formato y fechas (es-AR). Todas las fechas ISO se manejan en UTC
// para evitar corrimientos por zona horaria.

const nfARS0 = new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 0, minimumFractionDigits: 0,
});
const nfARS2 = new Intl.NumberFormat('es-AR', {
  style: 'currency', currency: 'ARS', currencyDisplay: 'narrowSymbol',
  maximumFractionDigits: 2, minimumFractionDigits: 2,
});
const nfUSDPlain = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfCompact = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const nfDecimal0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const nfDecimal2 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const nfDateUTC = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const nfMonthUTC = new Intl.DateTimeFormat('es-AR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const nfLongUTC = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function parseISO(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function isoUTC(date) {
  return date.toISOString().slice(0, 10);
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso, days) {
  const dt = parseISO(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return isoUTC(dt);
}

export function minusYearsISO(iso, years) {
  const [y, m, d] = iso.split('-').map(Number);
  const targetYear = y - years;
  const maxDay = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
  return `${String(targetYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`;
}

export function monthOf(iso) {
  return String(iso).slice(0, 7);
}

export function isValidISO(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return false;
  const dt = parseISO(iso);
  return !Number.isNaN(dt.getTime()) && isoUTC(dt) === iso;
}

export function fmtDate(iso) {
  if (!isValidISO(iso)) return '';
  return nfDateUTC.format(parseISO(iso));
}

export function fmtDateLong(iso) {
  if (!isValidISO(iso)) return '';
  return nfLongUTC.format(parseISO(iso));
}

export function fmtMonth(ym) {
  if (!/^\d{4}-\d{2}$/.test(String(ym))) return '';
  return nfMonthUTC.format(parseISO(`${ym}-15`));
}

export function fmtARS(n) {
  return Number.isFinite(n) ? nfARS0.format(n) : '—';
}

export function fmtARS2(n) {
  return Number.isFinite(n) ? nfARS2.format(n) : '—';
}

export function fmtUSD(n) {
  if (!Number.isFinite(n)) return '—';
  return `US$ ${nfUSDPlain.format(n)}`;
}

export function fmtPct(ratio, { signed = false, decimals = 1 } = {}) {
  if (!Number.isFinite(ratio)) return '—';
  const value = ratio * 100;
  const nf = decimals === 0 ? nfDecimal0 : new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  });
  const sign = signed && value > 0 ? '+' : '';
  return `${sign}${nf.format(value)}%`;
}

// Recibe un porcentaje ya expresado en puntos (ej. 2.8 para 2,8 %).
export function fmtPctPoints(points, { signed = false, decimals = 1 } = {}) {
  if (!Number.isFinite(points)) return '—';
  return fmtPct(points / 100, { signed, decimals });
}

export function fmtInt(n) {
  return Number.isFinite(n) ? nfDecimal0.format(n) : '—';
}

export function compactARS(n) {
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs < 1000) return `${sign}$${nfDecimal0.format(abs)}`;
  return `${sign}$${nfCompact.format(abs)}`;
}

export function compactNumber(n) {
  if (!Number.isFinite(n)) return '—';
  return nfCompact.format(n);
}

// "1.000.000" -> 1000000 ; "1000,50" -> 1000.5 ; texto inválido -> NaN
export function parseAmount(input) {
  if (typeof input === 'number') return input;
  let s = String(input ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  else if (/\.\d{3}$/.test(s) && s.length > 4) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function formatAmountInput(n) {
  if (!Number.isFinite(n)) return '';
  const hasDecimals = Math.abs(n - Math.round(n)) > 1e-9;
  return hasDecimals ? nfDecimal2.format(n) : nfDecimal0.format(n);
}

export function formatAmountInputUSD(n) {
  return formatAmountInput(n);
}

export function escapeHTML(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
