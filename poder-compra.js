// Sección 1: Poder de compra.

import { clearMemoryCache } from './api.js';
import { renderLineChart } from './chart.js';
import {
  PATTERNS, PATTERN_ORDER, buildSeries, convertPattern, convertUsdToArs, deflateSeries,
  getDolar, getDolarRate, getIPC, getUVA, isPatternAvailableFrom,
} from './datos.js';
import {
  compactARS, fmtARS, fmtDate, fmtDateLong, fmtMonth, fmtPct, fmtUSD,
  formatAmountInput, isValidISO, minusYearsISO, monthOf, parseAmount, todayISO,
} from './format.js';
import { buildHash, replaceHash } from './urlstate.js';

const $ = (sel, root = document) => root.querySelector(sel);

export function createPoderCompra() {
  const els = {
    form: $('#poder-form'),
    monto: $('#pc-monto'),
    moneyWrap: $('#pc-money-wrap'),
    prefix: $('#pc-prefix'),
    montoHint: $('#pc-monto-hint'),
    moneda: $('#pc-moneda'),
    ref: $('#pc-ref'),
    refWrap: $('#pc-ref-wrap'),
    desde: $('#pc-desde'),
    hasta: $('#pc-hasta'),
    swap: $('#pc-swap'),
    quick: document.querySelectorAll('[data-quick]'),
    patrones: $('#pc-patrones'),
    usdNote: $('#pc-usd-note'),
    resultLabel: $('#pc-result-label'),
    resultValue: $('#pc-result-value'),
    delta: $('#pc-delta'),
    meta: $('#pc-meta'),
    warning: $('#pc-warning'),
    chart: $('#pc-chart'),
    chartSub: $('#pc-chart-sub'),
    chartNote: $('#pc-chart-note'),
    realWrap: $('#pc-real-wrap'),
    real: $('#pc-real'),
    realLabel: $('#pc-real-label'),
    compare: $('#pc-compare'),
    error: $('#poder-error'),
    errorDetail: $('#poder-error-detail'),
    retry: $('#poder-retry'),
  };

  const DOLLAR_REFS = ['blue', 'oficial', 'mep', 'ccl'];
  const hoy = todayISO();
  const state = {
    monto: 1000000,
    moneda: 'ars',
    ref: 'blue',
    desde: minusYearsISO(hoy, 1),
    hasta: hoy,
    patron: 'inflacion',
    real: false,
  };

  let token = 0;
  let compareToken = 0;
  let montoTimer = null;
  let renderTimer = null;
  let initialized = false;

  function syncInputs() {
    els.monto.value = formatAmountInput(state.monto);
    els.desde.value = state.desde;
    els.hasta.value = state.hasta;
    els.desde.max = hoy;
    els.hasta.max = hoy;
    const esUSD = state.moneda === 'usd';
    els.prefix.textContent = esUSD ? 'US$' : '$';
    els.montoHint.textContent = esUSD ? 'En dólares estadounidenses' : 'En pesos argentinos';
    els.moneyWrap.classList.toggle('is-usd', esUSD);
    const monedaRadio = els.moneda.querySelector(`input[value="${state.moneda}"]`);
    if (monedaRadio) monedaRadio.checked = true;
    els.ref.value = state.ref;
    els.refWrap.hidden = !esUSD;
    const radio = els.patrones.querySelector(`input[value="${state.patron}"]`);
    if (radio) radio.checked = true;
    els.real.checked = state.real;
  }

  function getParams() {
    return {
      monto: state.monto,
      moneda: state.moneda === 'usd' ? 'usd' : '',
      ref: state.moneda === 'usd' ? state.ref : '',
      desde: state.desde,
      hasta: state.hasta,
      patron: state.patron,
      real: state.real ? '1' : '',
    };
  }

  function syncHash() {
    replaceHash(buildHash('poder-compra', getParams()));
  }

  function showError(show, detail = '') {
    els.error.hidden = !show;
    if (detail) els.errorDetail.textContent = detail;
  }

  function setLoading() {
    els.resultValue.textContent = '…';
    els.resultLabel.textContent = 'Calculando…';
    els.delta.textContent = '—';
    els.delta.className = 'delta';
    els.meta.textContent = '';
    els.usdNote.hidden = true;
    els.usdNote.textContent = '';
    els.warning.hidden = true;
  }

  async function computeBase() {
    if (state.moneda !== 'usd') return { ok: true, ars: state.monto, rate: null };
    return convertUsdToArs(state.ref, state.monto, state.desde);
  }

  function renderBaseFailure(base) {
    els.resultLabel.textContent = '';
    els.resultValue.textContent = 'Sin datos';
    els.delta.textContent = '—';
    els.delta.className = 'delta';
    els.meta.textContent = '';
    els.usdNote.hidden = true;
    els.usdNote.textContent = '';
    els.realWrap.hidden = true;
    els.chartSub.textContent = '';
    els.chartNote.textContent = '';
    els.chart.innerHTML = '<p class="chart-empty">No se pudo convertir el monto en dólares para esa fecha.</p>';
    els.warning.hidden = false;
    if (base.reason === 'error') {
      els.warning.textContent = 'No pudimos cargar la cotización del dólar. Revisá tu conexión e intentá de nuevo.';
    } else if (base.desde) {
      const detalle = base.detalle || `Hay datos desde ${fmtDate(base.desde)}.`;
      els.warning.textContent = `${detalle} Probá con una fecha desde el ${fmtDate(base.desde)} o elegí otro dólar.`;
    } else {
      els.warning.textContent = 'No hay cotización para esa fecha y ese dólar.';
    }
  }

  async function renderUsdNote(myToken, base, arsValue) {
    if (state.moneda !== 'usd') {
      els.usdNote.hidden = true;
      els.usdNote.textContent = '';
      return;
    }
    let text = `Conversión: ${fmtUSD(state.monto)} × ${fmtARS(base.rate)} (${base.label.toLowerCase()}, ${fmtDate(base.fecha)}) = ${fmtARS(base.ars)}.`;
    const todayRate = await getDolarRate(state.ref, state.hasta);
    if (myToken !== token) return;
    if (todayRate.ok && todayRate.rate > 0) {
      text += ` Equivale a ${fmtUSD(arsValue / todayRate.rate)} al ${todayRate.label.toLowerCase()} del ${fmtDate(todayRate.fecha)}.`;
    }
    els.usdNote.textContent = text;
    els.usdNote.hidden = false;
  }

  async function renderResult(myToken, base) {
    const r = await convertPattern(state.patron, state.desde, state.hasta, base.ars);
    if (myToken !== token) return;
    const cfg = PATTERNS[state.patron];
    const esUSD = state.moneda === 'usd';

    if (!r.ok) {
      els.resultLabel.textContent = '';
      els.resultValue.textContent = 'Sin datos';
      els.delta.textContent = '—';
      els.delta.className = 'delta';
      els.meta.textContent = '';
      els.usdNote.hidden = true;
      els.usdNote.textContent = '';
      if (r.reason === 'error') {
        els.warning.hidden = false;
        els.warning.textContent = 'No pudimos cargar esta serie. Revisá tu conexión e intentá de nuevo.';
      } else if (r.desde) {
        els.warning.hidden = false;
        const detalle = r.detalle || `Hay datos desde ${fmtDate(r.desde)}.`;
        els.warning.textContent = `${detalle} Probá con una fecha desde el ${fmtDate(r.desde)}.`;
      } else {
        els.warning.hidden = false;
        els.warning.textContent = 'No hay datos para esa combinación de fechas.';
      }
      return;
    }

    els.resultLabel.textContent = esUSD
      ? `Para comprar lo mismo que ${fmtUSD(state.monto)} del ${fmtDateLong(state.desde)} necesitás:`
      : `Para comprar lo mismo que ${fmtARS(state.monto)} el ${fmtDateLong(state.desde)} necesitás:`;
    els.resultValue.textContent = fmtARS(r.value);
    const up = r.cambio > 0.00005;
    const down = r.cambio < -0.00005;
    els.delta.className = `delta${up ? ' is-up' : ''}${down ? ' is-down' : ''}`;
    els.delta.textContent = r.cambio === 0 ? 'Sin cambios' : fmtPct(r.cambio, { signed: true });
    els.meta.textContent = `${r.asOfText === 'hoy' ? 'Hoy' : r.asOfText.charAt(0).toUpperCase() + r.asOfText.slice(1)} · ${r.meta}`;
    void renderUsdNote(myToken, base, r.value);
    if (r.note) {
      els.warning.hidden = false;
      els.warning.textContent = r.note;
    } else {
      els.warning.hidden = true;
      els.warning.textContent = '';
    }

    // Toggle de ajuste real solo para patrones dólar.
    const canReal = cfg.kind === 'dolar';
    els.realWrap.hidden = !canReal;
    if (canReal) {
      els.realLabel.textContent = `Gráfico en pesos de ${fmtMonth(monthOf(state.desde))} (sin inflación)`;
    }
  }

  async function renderCompare(myToken, base) {
    const results = base.ok
      ? await Promise.all(
        PATTERN_ORDER.map(async (key) => ({ key, res: await convertPattern(key, state.desde, state.hasta, base.ars) })),
      )
      : PATTERN_ORDER.map((key) => ({ key, res: base }));
    if (myToken !== compareToken) return;
    els.compare.innerHTML = results
      .map(({ key, res }) => {
        const cfg = PATTERNS[key];
        const pressed = key === state.patron;
        let valueHTML = 'Sin datos';
        let subHTML = '';
        let subClass = 'compare-delta';
        if (res.ok) {
          valueHTML = fmtARS(res.value);
          const up = res.cambio > 0.00005;
          const down = res.cambio < -0.00005;
          subHTML = res.cambio === 0 ? 'Sin cambios' : fmtPct(res.cambio, { signed: true });
          subClass += up ? ' is-up' : down ? ' is-down' : '';
        } else if (!base.ok) {
          subHTML = base.reason === 'error' ? 'No se pudo cargar' : 'Sin datos';
        } else if (res.reason === 'error') {
          subHTML = 'No se pudo cargar';
        } else if (res.desde) {
          subHTML = `Desde ${fmtDate(res.desde)}`;
        }
        return `
          <button type="button" class="compare-item" data-pattern="${key}" aria-pressed="${pressed}">
            <span class="compare-name">${cfg.label}</span>
            <span class="compare-value">${valueHTML}</span>
            <span class="${subClass}">${subHTML}</span>
          </button>`;
      })
      .join('');
  }

  async function renderChart(myToken, base) {
    const s = state;
    const cfg = PATTERNS[s.patron];
    const baseText = state.moneda === 'usd'
      ? `${fmtUSD(s.monto)} (${fmtARS(base.ars)})`
      : fmtARS(base.ars);
    els.chartSub.textContent = `${baseText} según ${cfg.label} · ${fmtDate(s.desde)} → ${fmtDate(s.hasta)}`;
    els.chartNote.textContent = '';
    const baseSeries = await buildSeries(s.patron, s.desde, s.hasta, base.ars);
    if (myToken !== token) return;

    if (!baseSeries || !baseSeries.points.length) {
      els.chart.innerHTML = '<p class="chart-empty">No hay datos para graficar en este rango. Probá con fechas más recientes o desde la fecha disponible.</p>';
      els.chartNote.textContent = cfg.kind === 'dolar'
        ? `La serie del ${cfg.label.toLowerCase()} empieza el ${fmtDate(isPatternAvailableFrom(s.patron))}.`
        : cfg.kind === 'uva' ? 'La serie de UVA empieza el 31 de marzo de 2016.' : '';
      return;
    }

    let points = baseSeries.points;
    let realApplied = false;
    if (baseSeries.canReal && state.real) {
      const realPoints = await deflateSeries(points, s.desde);
      if (myToken !== token) return;
      if (realPoints) {
        points = realPoints;
        realApplied = true;
      }
    }

    const cfgLabel = cfg.label;
    renderLineChart(els.chart, {
      points,
      label: `${cfgLabel} para ${fmtARS(base.ars)} desde ${fmtDate(s.desde)} hasta ${fmtDate(s.hasta)}${realApplied ? ', en pesos de la fecha de origen' : ''}`,
      yFormat: (v) => fmtARS(v),
      yTickFormat: (v) => compactARS(v),
    });

    const notes = [];
    if (realApplied) {
      notes.push(`Valores expresados en pesos de ${fmtMonth(monthOf(s.desde))}, descontando la inflación (IPC) desde la fecha de origen.`);
    } else if (cfg.kind === 'dolar') {
      notes.push('Serie en pesos nominales. Activá el interruptor para descontar la inflación.');
    }
    if (s.patron === 'inflacion') {
      notes.push('El IPC es mensual: cada punto usa el índice del mes calendario.');
    }
    if (cfg.kind !== 'ipc' && points.length > 0) {
      notes.push('Máximo 280 puntos para el gráfico; en rangos largos la serie se muestrea.');
    }
    els.chartNote.textContent = notes.join(' ');
  }

  async function run(myToken) {
    const base = await computeBase();
    if (myToken !== token) return;
    if (!base.ok) {
      renderBaseFailure(base);
      renderCompare(++compareToken, base);
      return;
    }
    renderResult(myToken, base);
    renderChart(myToken, base);
    renderCompare(++compareToken, base);
  }

  function render() {
    const myToken = ++token;
    syncHash();
    setLoading();
    void run(myToken);
  }

  async function init(force = false) {
    if (force) {
      clearMemoryCache();
      try { localStorage.removeItem('pesos-reales:cache:' + '/finanzas/indices/inflacion'); } catch { /* noop */ }
      await Promise.allSettled([getIPC(true), getUVA(true), getDolar('oficial', true)]);
    }
    initialized = true;
    syncInputs();
    try {
      await getIPC();
      showError(false);
    } catch {
      showError(true, 'No se pudo cargar la serie de inflación. Revisá tu conexión e intentá de nuevo.');
    }
    render();
  }

  function applyParams(params) {
    const m = parseAmount(params.get('monto'));
    if (Number.isFinite(m) && m > 0) state.monto = m;
    const moneda = params.get('moneda');
    if (moneda === 'usd' || moneda === 'ars') state.moneda = moneda;
    const ref = params.get('ref');
    if (ref && DOLLAR_REFS.includes(ref)) state.ref = ref;
    const desde = params.get('desde');
    const hasta = params.get('hasta');
    if (desde && isValidISO(desde) && desde >= '1943-01-01' && desde <= hoy) state.desde = desde;
    if (hasta && isValidISO(hasta) && hasta >= '1943-01-01' && hasta <= hoy) state.hasta = hasta;
    if (state.desde > state.hasta) state.hasta = state.desde;
    const patron = params.get('patron');
    if (patron && PATTERNS[patron]) state.patron = patron;
    state.real = params.get('real') === '1' && PATTERNS[state.patron].kind === 'dolar';
    if (initialized) {
      syncInputs();
      render();
    }
  }

  /* -------------------------- Eventos -------------------------- */

  els.form.addEventListener('submit', (e) => e.preventDefault());

  els.moneda.addEventListener('change', (e) => {
    const value = e.target.value;
    if (value !== 'ars' && value !== 'usd') return;
    state.moneda = value;
    syncInputs();
    render();
  });

  els.ref.addEventListener('change', () => {
    state.ref = DOLLAR_REFS.includes(els.ref.value) ? els.ref.value : 'blue';
    syncInputs();
    render();
  });

  els.monto.addEventListener('input', () => {
    clearTimeout(montoTimer);
    montoTimer = setTimeout(() => {
      const n = parseAmount(els.monto.value);
      if (Number.isFinite(n) && n > 0) {
        state.monto = n;
        render();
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

  els.monto.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      els.monto.blur();
    }
  });

  function onDateChange() {
    let desde = cls(els.desde.value, state.desde);
    let hasta = cls(els.hasta.value, state.hasta);
    if (desde > hasta) {
      if (document.activeElement === els.desde) hasta = desde;
      else desde = hasta;
    }
    if (desde > hoy) desde = hoy;
    if (hasta > hoy) hasta = hoy;
    state.desde = desde;
    state.hasta = hasta;
    syncInputs();
    render();
  }

  function cls(value, fallback) {
    return isValidISO(value) && value >= '1943-01-01' && value <= hoy ? value : fallback;
  }

  els.desde.addEventListener('change', onDateChange);
  els.hasta.addEventListener('change', onDateChange);

  els.swap.addEventListener('click', () => {
    const tmp = state.desde;
    state.desde = state.hasta;
    state.hasta = tmp;
    syncInputs();
    render();
  });

  els.quick.forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.dataset.quick;
      let desde;
      if (q === '1y') desde = minusYearsISO(hoy, 1);
      else if (q === '5y') desde = minusYearsISO(hoy, 5);
      else if (q === 'dic2023') desde = '2023-12-01';
      else desde = '2001-12-01';
      state.desde = desde;
      state.hasta = hoy;
      syncInputs();
      render();
    });
  });

  els.patrones.addEventListener('change', (e) => {
    const value = e.target.value;
    if (!PATTERNS[value]) return;
    state.patron = value;
    if (PATTERNS[value].kind !== 'dolar') state.real = false;
    els.real.checked = state.real;
    render();
  });

  els.real.addEventListener('change', () => {
    state.real = els.real.checked;
    render();
  });

  els.compare.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pattern]');
    if (!btn) return;
    const pattern = btn.dataset.pattern;
    if (!PATTERNS[pattern] || pattern === state.patron) return;
    state.patron = pattern;
    if (PATTERNS[pattern].kind !== 'dolar') state.real = false;
    syncInputs();
    render();
  });

  els.retry.addEventListener('click', () => init(true));

  // Si el usuario vuelve a la pestaña después de un rato, refrescamos al recuperar foco
  // solo si pasó más de una hora desde la última carga (los TTL de api.js ya lo hacen).

  return {
    init,
    applyParams,
    getParams,
  };
}
