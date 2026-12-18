// Carga y normalización de series de ArgentinaDatos, conversiones y datos para gráficos.

import { getJSON } from './api.js';
import { fmtARS, fmtDate, fmtMonth, monthOf, todayISO } from './format.js';

export const PATTERNS = {
  inflacion: { label: 'Inflación (IPC)', short: 'Inflación', kind: 'ipc' },
  uva: { label: 'UVA', short: 'UVA', kind: 'uva' },
  oficial: { label: 'Dólar oficial', short: 'Oficial', kind: 'dolar', casa: 'oficial' },
  blue: { label: 'Dólar blue', short: 'Blue', kind: 'dolar', casa: 'blue' },
  mep: { label: 'Dólar MEP', short: 'MEP', kind: 'dolar', casa: 'bolsa' },
  ccl: { label: 'Dólar CCL', short: 'CCL', kind: 'dolar', casa: 'contadoconliqui' },
};

export const PATTERN_ORDER = ['inflacion', 'uva', 'oficial', 'blue', 'mep', 'ccl'];

/* ------------------------------ IPC ------------------------------ */

let ipcPromise = null;

function buildIPC(rows) {
  if (!Array.isArray(rows)) throw new Error('Respuesta de IPC inválida');
  const byMonth = new Map();
  for (const r of rows) {
    if (!r || typeof r.valor !== 'number' || !Number.isFinite(r.valor)) continue;
    const ym = String(r.fecha || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) byMonth.set(ym, r);
  }
  const entries = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const map = new Map();
  const list = [];
  let idx = 1;
  for (const [ym, r] of entries) {
    idx *= 1 + r.valor / 100;
    const item = { ym, idx, pct: r.valor, fecha: String(r.fecha) };
    map.set(ym, item);
    list.push(item);
  }
  if (!list.length) throw new Error('Serie IPC vacía');
  const last = list[list.length - 1];
  const prev = list[list.length - 2] || null;
  const [ly, lm] = last.ym.split('-').map(Number);
  const yearAgo = map.get(`${ly - 1}-${String(lm).padStart(2, '0')}`);
  return {
    map,
    list,
    firstYM: list[0].ym,
    lastYM: last.ym,
    lastFecha: last.fecha,
    lastPct: last.pct,
    prevPct: prev ? prev.pct : null,
    interanual: yearAgo ? (last.idx / yearAgo.idx - 1) * 100 : null,
  };
}

export function getIPC(force = false) {
  if (force) ipcPromise = null;
  if (!ipcPromise) {
    ipcPromise = getJSON('/finanzas/indices/inflacion', { ttl: 6 * 3600e3, force })
      .then(buildIPC)
      .catch((err) => {
        ipcPromise = null;
        throw err;
      });
  }
  return ipcPromise;
}

function findIPCMonth(ipc, ym) {
  const exact = ipc.map.get(ym);
  if (exact) return { item: exact, effectiveYM: ym, clamped: false };
  if (ym > ipc.lastYM) {
    return { item: ipc.map.get(ipc.lastYM), effectiveYM: ipc.lastYM, clamped: true, future: true };
  }
  if (ym < ipc.firstYM) return null;
  let best = null;
  for (const item of ipc.list) {
    if (item.ym <= ym) best = item;
    else break;
  }
  if (!best) return null;
  return { item: best, effectiveYM: best.ym, clamped: true, gap: true };
}

/* ------------------------------ UVA ------------------------------ */

let uvaPromise = null;

function buildUVA(rows) {
  if (!Array.isArray(rows)) throw new Error('Respuesta de UVA inválida');
  const byDate = new Map();
  for (const r of rows) {
    if (!r || !r.fecha || typeof r.valor !== 'number' || !(r.valor > 0)) continue;
    const fecha = String(r.fecha).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) byDate.set(fecha, { fecha, valor: r.valor });
  }
  const list = [...byDate.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!list.length) throw new Error('Serie UVA vacía');
  return { list, first: list[0], last: list[list.length - 1] };
}

export function getUVA(force = false) {
  if (force) uvaPromise = null;
  if (!uvaPromise) {
    uvaPromise = getJSON('/finanzas/indices/uva', { ttl: 6 * 3600e3, force })
      .then(buildUVA)
      .catch((err) => {
        uvaPromise = null;
        throw err;
      });
  }
  return uvaPromise;
}

/* ----------------------------- Dólares ---------------------------- */

const dolarPromises = new Map();

function buildDolar(casa, rows) {
  if (!Array.isArray(rows)) throw new Error(`Respuesta de dólar ${casa} inválida`);
  const byDate = new Map();
  for (const r of rows) {
    if (!r || !r.fecha || !(Number(r.venta) > 0)) continue;
    const fecha = String(r.fecha).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      byDate.set(fecha, { fecha, venta: Number(r.venta), compra: Number(r.compra) || 0 });
    }
  }
  const list = [...byDate.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!list.length) throw new Error(`Serie de dólar ${casa} vacía`);
  return { casa, list, first: list[0], last: list[list.length - 1] };
}

export function getDolar(casa, force = false) {
  if (force) dolarPromises.delete(casa);
  if (!dolarPromises.has(casa)) {
    const promise = getJSON(`/cotizaciones/dolares/${casa}`, { ttl: 3 * 3600e3, force })
      .then((rows) => buildDolar(casa, rows))
      .catch((err) => {
        dolarPromises.delete(casa);
        throw err;
      });
    dolarPromises.set(casa, promise);
  }
  return dolarPromises.get(casa);
}

/* --------------------------- Búsquedas ---------------------------- */

// Último elemento con `key <= date` en una lista ordenada ascendentemente.
export function lookupOnOrBefore(list, date, key = 'fecha') {
  let lo = 0;
  let hi = list.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][key] <= date) {
      res = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return res >= 0 ? { item: list[res], index: res } : null;
}

function ymToUTC(ym, day = 15) {
  const [y, m] = ym.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
}

/* -------------------------- Conversiones -------------------------- */

function convertIPC(ipc, from, to, amount) {
  const f = findIPCMonth(ipc, monthOf(from));
  const t = findIPCMonth(ipc, monthOf(to));
  if (!f || !t) {
    return { ok: false, reason: 'sin-datos', desde: `${ipc.firstYM}-01`, detalle: 'Hay datos de IPC desde 1943.' };
  }
  const factor = t.item.idx / f.item.idx;
  const notes = [];
  if (t.future) {
    notes.push(`El último dato de IPC disponible es de ${fmtMonth(ipc.lastYM)}; el resultado está expresado en pesos de ese mes.`);
  } else if (t.gap) {
    notes.push(`No hay dato de IPC para el mes de destino; se usó ${fmtMonth(t.effectiveYM)}.`);
  }
  if (f.future) {
    notes.push(`La fecha de origen es posterior al último IPC (${fmtMonth(ipc.lastYM)}); se tomó ese mes como origen.`);
  } else if (f.gap) {
    notes.push(`No hay dato de IPC para el mes de origen; se usó ${fmtMonth(f.effectiveYM)}.`);
  }
  const effectiveDate = `${t.effectiveYM}-01`;
  const isToday = to === todayISO() && !t.clamped;
  return {
    ok: true,
    value: amount * factor,
    factor,
    cambio: factor - 1,
    meta: `IPC INDEC · ${fmtMonth(f.effectiveYM)} → ${fmtMonth(t.effectiveYM)}`,
    note: notes.join(' '),
    asOfText: isToday ? 'hoy' : `en ${fmtMonth(t.effectiveYM)}`,
    effectiveISO: effectiveDate,
    effectiveLabel: fmtMonth(t.effectiveYM),
  };
}

function convertUVA(uva, from, to, amount) {
  if (from < uva.first.fecha) {
    return { ok: false, reason: 'sin-datos', desde: uva.first.fecha, detalle: 'La serie de UVA empieza en 2016.' };
  }
  const f = lookupOnOrBefore(uva.list, from);
  const t = lookupOnOrBefore(uva.list, to);
  if (!f || !t) return { ok: false, reason: 'sin-datos', desde: uva.first.fecha };
  const factor = t.item.valor / f.item.valor;
  const notes = [];
  if (to > uva.last.fecha) {
    notes.push(`El último dato de UVA disponible es del ${fmtDate(uva.last.fecha)}; el resultado se calculó con ese valor.`);
  }
  const isToday = to === todayISO() && t.item.fecha === todayISO();
  return {
    ok: true,
    value: amount * factor,
    factor,
    cambio: factor - 1,
    meta: `UVA: ${f.item.valor.toLocaleString('es-AR')} → ${t.item.valor.toLocaleString('es-AR')}`,
    note: notes.join(' '),
    asOfText: isToday ? 'hoy' : `al ${fmtDate(t.item.fecha)}`,
    effectiveISO: t.item.fecha,
    effectiveLabel: fmtDate(t.item.fecha),
  };
}

function convertDolar(dolar, cfg, from, to, amount) {
  if (from < dolar.first.fecha) {
    return { ok: false, reason: 'sin-datos', desde: dolar.first.fecha, detalle: 'La serie del dólar empieza en 2011 (MEP en 2018).' };
  }
  const f = lookupOnOrBefore(dolar.list, from);
  const t = lookupOnOrBefore(dolar.list, to);
  if (!f || !t) return { ok: false, reason: 'sin-datos', desde: dolar.first.fecha };
  const factor = t.item.venta / f.item.venta;
  const notes = [];
  if (to > dolar.last.fecha) {
    notes.push(`El último dato de ${cfg.label.toLowerCase()} disponible es del ${fmtDate(dolar.last.fecha)} (venta ${fmtARS(dolar.last.venta)}).`);
  }
  const isToday = to === todayISO() && t.item.fecha === todayISO();
  return {
    ok: true,
    value: amount * factor,
    factor,
    cambio: factor - 1,
    meta: `${cfg.label} venta ${fmtARS(t.item.venta)} · ${fmtDate(t.item.fecha)}`,
    note: notes.join(' '),
    asOfText: isToday ? 'hoy' : `al ${fmtDate(t.item.fecha)}`,
    effectiveISO: t.item.fecha,
    effectiveLabel: fmtDate(t.item.fecha),
  };
}

// Cotización de venta del dólar de referencia para una fecha (último dato disponible).
export async function getDolarRate(patternKey, dateISO) {
  const cfg = PATTERNS[patternKey];
  if (!cfg || cfg.kind !== 'dolar') return { ok: false, reason: 'desconocido' };
  try {
    const dolar = await getDolar(cfg.casa);
    if (dateISO < dolar.first.fecha) {
      return {
        ok: false,
        reason: 'sin-datos',
        desde: dolar.first.fecha,
        detalle: `La serie del ${cfg.label.toLowerCase()} empieza el ${fmtDate(dolar.first.fecha)}.`,
      };
    }
    const hit = lookupOnOrBefore(dolar.list, dateISO);
    if (!hit) return { ok: false, reason: 'sin-datos', desde: dolar.first.fecha };
    return {
      ok: true,
      rate: hit.item.venta,
      fecha: hit.item.fecha,
      label: cfg.label,
      key: patternKey,
    };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

// Convierte un monto en USD a ARS usando la venta del dólar elegido en la fecha indicada.
export async function convertUsdToArs(patternKey, usd, dateISO) {
  const r = await getDolarRate(patternKey, dateISO);
  if (!r.ok) return r;
  return { ...r, ars: usd * r.rate };
}

export async function convertPattern(pattern, from, to, amount) {
  const cfg = PATTERNS[pattern];
  if (!cfg) return { ok: false, reason: 'desconocido' };
  try {
    if (cfg.kind === 'ipc') return convertIPC(await getIPC(), from, to, amount);
    if (cfg.kind === 'uva') return convertUVA(await getUVA(), from, to, amount);
    return convertDolar(await getDolar(cfg.casa), cfg, from, to, amount);
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/* ------------------------ Series para gráfico --------------------- */

const MAX_POINTS = 280;

function downsample(points, max = MAX_POINTS) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out = [];
  let lastT = null;
  for (let i = 0; i < max; i++) {
    const p = points[Math.round(i * step)];
    if (p.t !== lastT) {
      out.push(p);
      lastT = p.t;
    }
  }
  return out;
}

export async function buildSeries(pattern, from, to, amount) {
  const cfg = PATTERNS[pattern];
  if (!cfg) return null;
  try {
    if (cfg.kind === 'ipc') {
      const ipc = await getIPC();
      const f = findIPCMonth(ipc, monthOf(from));
      const t = findIPCMonth(ipc, monthOf(to));
      if (!f || !t) return null;
      const fromYM = f.effectiveYM;
      const toYM = t.effectiveYM;
      const points = [];
      for (const item of ipc.list) {
        if (item.ym < fromYM) continue;
        if (item.ym > toYM) break;
        points.push({
          t: ymToUTC(item.ym),
          y: amount * (item.idx / f.item.idx),
          label: fmtMonth(item.ym),
        });
      }
      return {
        kind: 'ipc',
        canReal: false,
        points: downsample(points, 400),
        effectiveFrom: fromYM,
        effectiveTo: toYM,
      };
    }

    if (cfg.kind === 'uva') {
      const uva = await getUVA();
      if (from < uva.first.fecha) return null;
      const f = lookupOnOrBefore(uva.list, from);
      const t = lookupOnOrBefore(uva.list, to);
      if (!f || !t) return null;
      const points = [];
      for (let i = f.index; i <= t.index; i++) {
        const item = uva.list[i];
        points.push({
          t: Date.parse(`${item.fecha}T00:00:00Z`),
          y: amount * (item.valor / f.item.valor),
          label: fmtDate(item.fecha),
        });
      }
      return {
        kind: 'uva',
        canReal: false,
        points: downsample(points),
        effectiveFrom: f.item.fecha,
        effectiveTo: t.item.fecha,
      };
    }

    const dolar = await getDolar(cfg.casa);
    if (from < dolar.first.fecha) return null;
    const f = lookupOnOrBefore(dolar.list, from);
    const t = lookupOnOrBefore(dolar.list, to);
    if (!f || !t) return null;
    const points = [];
    for (let i = f.index; i <= t.index; i++) {
      const item = dolar.list[i];
      points.push({
        t: Date.parse(`${item.fecha}T00:00:00Z`),
        y: amount * (item.venta / f.item.venta),
        label: fmtDate(item.fecha),
      });
    }
    return {
      kind: 'dolar',
      canReal: true,
      points: downsample(points),
      effectiveFrom: f.item.fecha,
      effectiveTo: t.item.fecha,
    };
  } catch {
    return null;
  }
}

// Convierte una serie nominal en "pesos de la fecha de origen" descontando IPC.
export async function deflateSeries(points, fromISO) {
  const ipc = await getIPC();
  const fm = findIPCMonth(ipc, monthOf(fromISO));
  if (!fm) return null;
  return points.map((p) => {
    const iso = new Date(p.t).toISOString().slice(0, 10);
    const m = findIPCMonth(ipc, monthOf(iso));
    if (!m) return p;
    const inflation = m.item.idx / fm.item.idx;
    return { ...p, y: p.y / inflation };
  });
}

export function isPatternAvailableFrom(pattern) {
  if (pattern === 'inflacion') return '1943-01-01';
  if (pattern === 'uva') return '2016-03-31';
  if (pattern === 'mep') return '2018-10-29';
  return '2011-01-03';
}
