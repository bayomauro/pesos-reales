// Sección 2: Dónde guardar pesos.

import { clearMemoryCache, getJSON } from './api.js';
import { getIPC } from './datos.js';
import {
  escapeHTML, fmtARS, fmtDate, fmtMonth, fmtPct, fmtPctPoints, fmtUSD,
  formatAmountInput, parseAmount, todayISO,
} from './format.js';
import { buildHash, replaceHash } from './urlstate.js';

const $ = (sel, root = document) => root.querySelector(sel);

const TERMS = [30, 60, 90, 180, 365];
const PLAZOS = [30, 60, 90, 180, 365];
const ROW_LIMIT = 15;
const CATEGORY_LABELS = {
  plazo_fijo: 'Plazo fijo',
  fci: 'FCI money market',
  cripto: 'Criptopesos',
  caucion: 'Cauciones',
};

const BANCOS = {
  'BANCO DE LA NACION ARGENTINA': 'Banco Nación',
  'BANCO DE GALICIA Y BUENOS AIRES S.A.': 'Galicia',
  'BANCO BBVA ARGENTINA S.A.': 'BBVA',
  'BANCO SANTANDER ARGENTINA S.A.': 'Santander',
  'BANCO DE LA PROVINCIA DE BUENOS AIRES': 'Banco Provincia',
  'BANCO MACRO S.A.': 'Macro',
  'INDUSTRIAL AND COMMERCIAL BANK OF CHINA (ARGENTINA) S.A.U.': 'ICBC',
  'BANCO DE LA CIUDAD DE BUENOS AIRES': 'Banco Ciudad',
  'BANCO PATAGONIA S.A.': 'Patagonia',
  'BANCO CREDICOOP COOPERATIVO LIMITADO': 'Credicoop',
  'BANCO BICA S.A.': 'Bica',
  'BANCO CMF S.A.': 'CMF',
  'BANCO COMAFI SOCIEDAD ANONIMA': 'Comafi',
  'BANCO DE COMERCIO S.A.': 'Banco de Comercio',
  'BANCO DE FORMOSA S.A.': 'Banco de Formosa',
  'BANCO DE LA PROVINCIA DE CORDOBA S.A.': 'Bancor',
  'BANCO DEL CHUBUT S.A.': 'Banco del Chubut',
  'BANCO DEL SOL S.A.': 'Banco del Sol',
  'BANCO DINO S.A.': 'Banco Dino',
  'BANCO HIPOTECARIO S.A.': 'Banco Hipotecario',
  'BANCO JULIO SOCIEDAD ANONIMA': 'Banco Julio',
  'BANCO MARIVA S.A.': 'Banco Mariva',
  'BANCO MASVENTAS S.A.': 'Masventas',
  'BANCO MERIDIAN S.A.': 'Meridian',
  'BANCO PROVINCIA DE TIERRA DEL FUEGO': 'Banco Provincia TDF',
  'BANCO VOII S.A.': 'VOII',
  'BIBANK S.A.': 'BiBank',
  'CRÉDITO REGIONAL COMPAÑÍA FINANCIERA S.A.U.': 'Crédito Regional',
  'REBA COMPAÑIA FINANCIERA S.A.': 'REBA',
  'Banco Piano': 'Banco Piano',
  UALA: 'Ualá',
  Cocos: 'Cocos',
  Brubank: 'Brubank',
};

const CRIPTO = {
  ARGT_PRIME: 'ARGt Prime',
  BELO: 'Belo',
  CAPYFI: 'Capyfi',
  KPK_ARC: 'KPK (Morpho)',
  KPK_ETHEREUM: 'KPK (Morpho)',
  RIPIO: 'Ripio',
};

function titleCase(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
}

function bankName(raw) {
  return BANCOS[raw] || titleCase(raw).replace(/\bS\.?A\.?(U\.?)?\b/gi, '').trim();
}

function criptoName(raw) {
  if (CRIPTO[raw]) return CRIPTO[raw];
  return titleCase(String(raw).replace(/_/g, ' '));
}

function fciPeriodo(period) {
  if (period === 'ultimos7Dias') return 'últimos 7 días';
  if (period === 'unMes') return 'último mes';
  if (period === 'noventaDias') return 'últimos 90 días';
  if (period === 'doceMeses') return 'últimos 12 meses';
  return 'período reciente';
}

/* ----------------------- Normalización de datos ----------------------- */

function normalizePF(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((b) => {
    const tramos = [];
    for (const t of Array.isArray(b.tasas) ? b.tasas : []) {
      if (!t) continue;
      const min = Number(t.plazoMinDias);
      const max = Number(t.plazoMaxDias);
      const tna = Number(t.tna);
      if (Number.isFinite(min) && Number.isFinite(max) && Number.isFinite(tna) && tna > 0) {
        tramos.push({ min, max, tna });
      }
    }
    return {
      nombre: bankName(b.entidad),
      tnaClientes: Number(b.tnaClientes) > 0 ? Number(b.tnaClientes) : null,
      tramos,
    };
  }).filter((b) => b.nombre);
}

function normalizeFCI(rows) {
  const fondos = Array.isArray(rows) ? rows : Array.isArray(rows?.fondos) ? rows.fondos : [];
  return fondos
    .filter((f) => f && f.moneda === 'Peso Argentino' && f.tipoRenta === 'Mercado de Dinero'
      && Number.isFinite(Number(f.rendimientos?.tnaEstimada)))
    .map((f) => {
      const r = f.rendimientos;
      const tna = Number(r.tnaEstimada) / 100;
      return {
        nombre: String(f.nombre || ''),
        administradora: String(f.administradora || ''),
        tna,
        periodo: fciPeriodo(r.tnaEstimadaPeriodo),
        fecha: f.fecha ? String(f.fecha) : '',
      };
    })
    .filter((f) => f.tna > 0)
    .sort((a, b) => b.tna - a.tna);
}

function normalizeCripto(rows) {
  if (!Array.isArray(rows)) return [];
  const out = [];
  let kpkAdded = false;
  for (const r of rows) {
    if (!r) continue;
    const tna = Number(r.tna);
    if (!Number.isFinite(tna) || tna <= 0) continue;
    const entidad = String(r.entidad || '');
    const esKPK = entidad.startsWith('KPK_');
    if (esKPK && kpkAdded) continue;
    if (esKPK) kpkAdded = true;
    out.push({ nombre: criptoName(entidad), token: String(r.token || ''), tna });
  }
  return out.sort((a, b) => b.tna - a.tna);
}

function normalizeCauciones(rows) {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => ({ plazo: Number(r.plazo), tasa: Number(r.tasaActual) / 100 }))
    .filter((r) => Number.isFinite(r.plazo) && r.plazo > 0 && Number.isFinite(r.tasa) && r.tasa > 0)
    .sort((a, b) => a.plazo - b.plazo);
}

function normalizeREM(rows) {
  if (!Array.isArray(rows)) return null;
  const row = rows.find((r) => r && typeof r.indicador === 'string'
    && r.indicador.startsWith('Precios minoristas (IPC nivel general')
    && r.periodoTipo === 'proximos_12_meses'
    && r.muestra === 'todos'
    && Number.isFinite(Number(r.mediana)));
  if (!row) return null;
  return { mediana: Number(row.mediana), informe: row.informe || row.fecha || '' };
}

function normalizeUSD(rows) {
  if (!Array.isArray(rows)) return [];
  const names = { BNA: 'BNA', GALICIA: 'Galicia', IOL: 'IOL', SUPERVIELLE: 'Supervielle' };
  return rows
    .map((r) => ({
      entidad: names[r.entidad] || titleCase(r.entidad),
      tasa: Number(r.tasa),
      tope: Number.isFinite(Number(r.tope)) && Number(r.tope) > 0 ? Number(r.tope) : null,
    }))
    .filter((r) => Number.isFinite(r.tasa) && r.tasa > 0)
    .sort((a, b) => b.tasa - a.tasa);
}

/* ------------------------- Cálculo de opciones ------------------------ */

function exactPFForDays(bank, days) {
  const matches = bank.tramos.filter((t) => t.min <= days && days <= t.max);
  if (!matches.length) return null;
  return { tna: Math.max(...matches.map((t) => t.tna)) };
}

function pfForDays(bank, days) {
  const exact = exactPFForDays(bank, days);
  if (exact) return { tna: exact.tna, general: false };
  if (bank.tnaClientes != null) return { tna: bank.tnaClientes, general: true };
  return null;
}

function buildInstruments(model, amount, days) {
  const list = [];
  const rem = model.rem ? model.rem.mediana / 100 : null;

  function add(categoria, nombre, detalle, tna) {
    if (!Number.isFinite(tna) || tna <= 0) return;
    const tea = Math.pow(1 + tna / 365, 365) - 1;
    const ganancia = amount * tna * days / 365;
    const tasaReal = rem != null ? (1 + tea) / (1 + rem) - 1 : null;
    list.push({ categoria, nombre, detalle, tna, tea, ganancia, tasaReal });
  }

  for (const bank of model.pf) {
    const match = pfForDays(bank, days);
    if (!match) continue;
    add(
      'plazo_fijo',
      bank.nombre,
      match.general ? `Tasa general · sin tramo vigente a ${days} días` : `Plazo fijo a ${days} días`,
      match.tna,
    );
  }

  for (const f of model.fci) {
    add('fci', f.nombre, `${f.administradora || 'Fondo'} · TNA según ${f.periodo}`, f.tna);
  }

  for (const c of model.cripto) {
    add('cripto', c.nombre, `Token ${c.token} · tasa variable`, c.tna);
  }

  if (model.cauciones.length) {
    const upTo = model.cauciones.filter((c) => c.plazo <= days);
    const pool = upTo.length ? upTo : [model.cauciones[0]];
    const best = pool.reduce((a, b) => (b.tasa > a.tasa ? b : a));
    add('caucion', 'Cauciones en pesos', `Plazo ${best.plazo} días · mejor punta colocadora a ≤ ${days} días`, best.tasa);
  }

  return list.sort((a, b) => b.ganancia - a.ganancia);
}

/* ------------------------------ Sección ------------------------------- */

export function createTasas() {
  const els = {
    form: $('#tasas-form'),
    monto: $('#ts-monto'),
    plazo: $('#ts-plazo'),
    filters: document.querySelectorAll('.chip-filter'),
    stats: $('#tasas-stats'),
    partial: $('#tasas-partial'),
    tableSub: $('#ts-table-sub'),
    count: $('#ts-count'),
    gainHead: $('#ts-gain-head'),
    tbody: $('#ts-tbody'),
    empty: $('#ts-empty'),
    more: $('#ts-more'),
    strip: $('#ts-term-strip'),
    usdMonto: $('#ts-usd-monto'),
    usdPlazo: $('#ts-usd-plazo'),
    usdTbody: $('#ts-usd-tbody'),
    usdEmpty: $('#ts-usd-empty'),
    error: $('#tasas-error'),
    errorDetail: $('#tasas-error-detail'),
    retry: $('#tasas-retry'),
  };

  const state = {
    monto: 1000000,
    plazo: 30,
    filter: 'todos',
    usdMonto: 1000,
    expand: false,
  };

  let model = null;
  let initialized = false;
  let montoTimer = null;
  let usdTimer = null;

  function getParams() {
    return {
      monto: state.monto,
      plazo: state.plazo,
      filtro: state.filter === 'todos' ? '' : state.filter,
      usd: state.usdMonto,
    };
  }

  function syncHash() {
    replaceHash(buildHash('tasas', getParams()));
  }

  function setError(show, detail = '') {
    els.error.hidden = !show;
    if (detail) els.errorDetail.textContent = detail;
  }

  function showSkeleton() {
    els.stats.innerHTML = Array.from({ length: 4 }, () => '<div class="stat-card skeleton" aria-hidden="true"></div>').join('');
  }

  function renderStats() {
    const ipc = model.ipc;
    const rem = model.rem;
    const best30 = bestPFForTerm(model.pf, 30);
    const cards = [];

    cards.push(`
      <div class="stat-card">
        <span class="stat-label">Inflación mensual</span>
        <span class="stat-value">${ipc ? fmtPctPoints(ipc.lastPct) : '—'}</span>
        <span class="stat-sub">${ipc ? `${fmtMonth(ipc.lastYM)} · INDEC` : 'Sin datos'}</span>
      </div>`);
    cards.push(`
      <div class="stat-card">
        <span class="stat-label">Inflación interanual</span>
        <span class="stat-value">${ipc && ipc.interanual != null ? fmtPctPoints(ipc.interanual) : '—'}</span>
        <span class="stat-sub">${ipc ? `A ${fmtMonth(ipc.lastYM)} · INDEC` : 'Sin datos'}</span>
      </div>`);
    const remLabel = rem && /^\d{4}-\d{2}$/.test(String(rem.informe)) ? fmtMonth(rem.informe) : rem?.informe;
    cards.push(`
      <div class="stat-card">
        <span class="stat-label">Inflación esperada 12 meses</span>
        <span class="stat-value">${rem ? fmtPctPoints(rem.mediana) : '—'}</span>
        <span class="stat-sub">${rem ? `Mediana REM ${remLabel}` : 'Sin datos REM'}</span>
      </div>`);
    cards.push(`
      <div class="stat-card">
        <span class="stat-label">Mejor plazo fijo a 30 días</span>
        <span class="stat-value">${best30 ? fmtPct(best30.tna) : '—'}</span>
        <span class="stat-sub">${best30 ? escapeHTML(best30.nombre) : 'Sin tramo a 30 días'}</span>
      </div>`);

    els.stats.innerHTML = cards.join('');
  }

  function bestPFForTerm(pf, days) {
    let best = null;
    for (const bank of pf) {
      const match = exactPFForDays(bank, days);
      if (match && (!best || match.tna > best.tna)) best = { tna: match.tna, nombre: bank.nombre };
    }
    return best;
  }

  function renderTermStrip() {
    els.strip.innerHTML = TERMS.map((days) => {
      const best = bestPFForTerm(model.pf, days);
      return `
        <button type="button" class="term-btn" data-days="${days}" aria-pressed="${state.plazo === days}">
          <span class="term-days">${days} días</span>
          <span class="term-rate">${best ? fmtPct(best.tna) : '—'}</span>
          <span class="term-bank">${best ? escapeHTML(best.nombre) : 'Sin datos'}</span>
        </button>`;
    }).join('');
  }

  function renderTable() {
    const days = state.plazo;
    const amount = state.monto;
    const all = buildInstruments(model, amount, days);
    const filtered = state.filter === 'todos' ? all : all.filter((i) => i.categoria === state.filter);
    const visible = state.expand ? filtered : filtered.slice(0, ROW_LIMIT);

    els.gainHead.innerHTML = `Rinde en ${days} días`;
    els.tableSub.textContent = `${fmtARS(amount)} a ${days} días · proyección lineal con tasas vigentes. No incluye impuestos ni comisiones.`;
    els.count.textContent = `${filtered.length} ${filtered.length === 1 ? 'opción' : 'opciones'}`;

    els.empty.hidden = filtered.length > 0;
    if (filtered.length === 0) {
      els.tbody.innerHTML = '';
    } else {
      els.tbody.innerHTML = visible.map((i) => {
        const up = i.tasaReal != null && i.tasaReal > 0;
        const pillClass = i.tasaReal == null ? 'pill-neutral' : up ? 'pill-positive' : 'pill-negative';
        const pillIcon = i.tasaReal == null ? '' : up ? '#i-check' : '#i-down';
        const pillText = i.tasaReal == null ? 'Sin REM' : up ? 'Le gana' : 'Pierde';
        const ret = amount > 0 ? i.ganancia / amount : 0;
        return `
          <tr>
            <td class="cell-option" data-label="Opción">
              <div class="opt-name">
                <span class="opt-title">${escapeHTML(i.nombre)}</span>
                <span class="opt-sub">${escapeHTML(CATEGORY_LABELS[i.categoria])} · ${escapeHTML(i.detalle)}</span>
              </div>
            </td>
            <td class="num" data-label="TNA / TEA">
              <span class="cell-main">${fmtPct(i.tna, { decimals: 2 })}</span>
              <span class="cell-sub">TEA ${fmtPct(i.tea, { decimals: 2 })}</span>
            </td>
            <td class="num" data-label="Rinde en ${days} días">
              <span class="cell-main">${fmtARS(i.ganancia)}</span>
              <span class="cell-sub">${fmtPct(ret, { decimals: 2 })} en el plazo</span>
            </td>
            <td class="num" data-label="Tasa real vs. REM 12m">
              <div class="real-cell">
                <span class="cell-main">${i.tasaReal == null ? '—' : fmtPct(i.tasaReal, { signed: true, decimals: 1 })}</span>
                <span class="pill ${pillClass}">${pillIcon ? `<svg class="icon" aria-hidden="true"><use href="${pillIcon}"/></svg>` : ''}${pillText}</span>
              </div>
            </td>
          </tr>`;
      }).join('');
    }

    els.more.hidden = filtered.length <= ROW_LIMIT;
    if (!els.more.hidden) els.more.textContent = state.expand ? 'Mostrar menos' : `Mostrar todas (${filtered.length})`;
  }

  function gainForUSD(tasa, tope, monto, days) {
    const remunerado = tope ? Math.min(monto, tope) : monto;
    const gain = remunerado * (Math.pow(1 + tasa, days / 365) - 1);
    return { remunerado, gain };
  }

  function renderUSD() {
    const days = state.plazo;
    const monto = state.usdMonto;
    els.usdPlazo.textContent = `${days} días`;
    if (!model.usd.length) {
      els.usdEmpty.hidden = false;
      els.usdTbody.innerHTML = '';
      return;
    }
    els.usdEmpty.hidden = true;
    els.usdTbody.innerHTML = model.usd.map((r) => {
      const { remunerado, gain } = gainForUSD(r.tasa, r.tope, monto, days);
      return `
        <tr>
          <td class="cell-option" data-label="Entidad">
            <div class="opt-name">
              <span class="opt-title">${escapeHTML(r.entidad)}</span>
              <span class="opt-sub">Cuenta remunerada en USD</span>
            </div>
          </td>
          <td class="num" data-label="Tasa anual">
            <span class="cell-main">${fmtPct(r.tasa, { decimals: 2 })}</span>
            <span class="cell-sub">Tasa anual informada</span>
          </td>
          <td class="num" data-label="Tope remunerado">
            <span class="cell-main">${r.tope ? fmtUSD(r.tope) : 'Sin tope informado'}</span>
            <span class="cell-sub">${r.tope ? 'Máximo que rinde a esa tasa' : 'Todo el saldo'}</span>
          </td>
          <td class="num" data-label="Ganancia estimada">
            <span class="cell-main">${fmtUSD(gain)}</span>
            <span class="cell-sub">sobre ${fmtUSD(remunerado)} en ${days} días</span>
          </td>
        </tr>`;
    }).join('');
  }

  function renderPartial() {
    const labels = {
      pf: 'plazo fijo',
      fci: 'FCI money market',
      cripto: 'criptopesos',
      cauciones: 'cauciones',
      rem: 'REM',
      usd: 'cuentas en USD',
      ipc: 'inflación (IPC)',
    };
    if (!model.partialErrors.length) {
      els.partial.hidden = true;
      els.partial.textContent = '';
      return;
    }
    els.partial.hidden = false;
    els.partial.textContent = `Datos incompletos: no se pudieron cargar ${model.partialErrors.map((k) => labels[k] || k).join(', ')}. El ranking puede estar incompleto.`;
  }

  function render() {
    if (!model) return;
    syncHash();
    renderStats();
    renderPartial();
    renderTermStrip();
    renderTable();
    renderUSD();
  }

  function syncInputs() {
    els.monto.value = formatAmountInput(state.monto);
    els.plazo.value = String(state.plazo);
    els.usdMonto.value = formatAmountInput(state.usdMonto);
    els.filters.forEach((btn) => {
      const active = btn.dataset.filter === state.filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  async function loadModel(force = false) {
    const jobs = [
      ['pf', getJSON('/finanzas/tasas/plazoFijo', { ttl: 30 * 60e3, force })],
      ['fci', getJSON('/finanzas/fci/comparatasas', { ttl: 30 * 60e3, force })],
      ['cripto', getJSON('/finanzas/criptopesos', { ttl: 30 * 60e3, force })],
      ['cauciones', getJSON('/finanzas/cauciones/ars', { ttl: 5 * 60e3, force })],
      ['rem', getJSON('/finanzas/rem/ultimo', { ttl: 6 * 3600e3, force })],
      ['usd', getJSON('/finanzas/cuentas-remuneradas-usd', { ttl: 6 * 3600e3, force })],
      ['ipc', getIPC(force)],
    ];
    const settled = await Promise.allSettled(jobs.map(([, p]) => p));
    const data = {};
    const partialErrors = [];
    settled.forEach((res, i) => {
      const key = jobs[i][0];
      if (res.status === 'fulfilled') data[key] = res.value;
      else partialErrors.push(key);
    });

    return {
      pf: normalizePF(data.pf),
      fci: normalizeFCI(data.fci),
      cripto: normalizeCripto(data.cripto),
      cauciones: normalizeCauciones(data.cauciones),
      rem: normalizeREM(data.rem),
      usd: normalizeUSD(data.usd),
      ipc: data.ipc || null,
      partialErrors,
    };
  }

  async function init(force = false) {
    if (force) {
      clearMemoryCache();
      setError(false);
      showSkeleton();
    }
    showSkeleton();
    try {
      const fresh = await loadModel(force);
      model = fresh;
      initialized = true;
      const everythingFailed = fresh.partialErrors.length === 7;
      if (everythingFailed) {
        setError(true, 'No pudimos conectarnos con ArgentinaDatos. Revisá tu conexión e intentá de nuevo.');
        showSkeleton();
        return;
      }
      setError(false);
      syncInputs();
      render();
    } catch {
      setError(true, 'No pudimos cargar las tasas. Revisá tu conexión e intentá de nuevo.');
    }
  }

  function applyParams(params) {
    const m = parseAmount(params.get('monto'));
    if (Number.isFinite(m) && m > 0) state.monto = m;
    const plazo = Number(params.get('plazo'));
    if (PLAZOS.includes(plazo)) state.plazo = plazo;
    const filtro = params.get('filtro');
    if (filtro && (filtro === 'todos' || CATEGORY_LABELS[filtro])) state.filter = filtro;
    const usd = parseAmount(params.get('usd'));
    if (Number.isFinite(usd) && usd >= 0) state.usdMonto = usd;
    state.expand = false;
    if (initialized) {
      syncInputs();
      render();
    }
  }

  /* ------------------------------ Eventos ------------------------------ */

  els.form.addEventListener('submit', (e) => e.preventDefault());

  els.monto.addEventListener('input', () => {
    clearTimeout(montoTimer);
    montoTimer = setTimeout(() => {
      const n = parseAmount(els.monto.value);
      if (Number.isFinite(n) && n > 0) {
        state.monto = n;
        if (model) render();
      }
    }, 160);
  });
  els.monto.addEventListener('blur', () => {
    const n = parseAmount(els.monto.value);
    if (Number.isFinite(n) && n > 0) {
      state.monto = n;
      els.monto.value = formatAmountInput(n);
    } else {
      els.monto.value = formatAmountInput(state.monto);
    }
  });

  els.plazo.addEventListener('change', () => {
    const days = Number(els.plazo.value);
    if (!PLAZOS.includes(days)) return;
    state.plazo = days;
    state.expand = false;
    render();
  });

  els.filters.forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = btn.dataset.filter;
      if (f !== 'todos' && !CATEGORY_LABELS[f]) return;
      state.filter = f;
      state.expand = false;
      els.filters.forEach((b) => {
        const active = b.dataset.filter === f;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      render();
    });
  });

  els.more.addEventListener('click', () => {
    state.expand = !state.expand;
    renderTable();
  });

  els.strip.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-days]');
    if (!btn) return;
    const days = Number(btn.dataset.days);
    if (!PLAZOS.includes(days)) return;
    state.plazo = days;
    state.expand = false;
    els.plazo.value = String(days);
    render();
  });

  els.usdMonto.addEventListener('input', () => {
    clearTimeout(usdTimer);
    usdTimer = setTimeout(() => {
      const n = parseAmount(els.usdMonto.value);
      if (Number.isFinite(n) && n >= 0) {
        state.usdMonto = n;
        if (model) {
          syncHash();
          renderUSD();
        }
      }
    }, 160);
  });
  els.usdMonto.addEventListener('blur', () => {
    const n = parseAmount(els.usdMonto.value);
    if (Number.isFinite(n) && n >= 0) {
      state.usdMonto = n;
      els.usdMonto.value = formatAmountInput(n);
    } else {
      els.usdMonto.value = formatAmountInput(state.usdMonto);
    }
  });

  els.retry.addEventListener('click', () => init(true));

  return { init, applyParams, getParams };
}
