// Arranque: tema, pestañas con estado en URL e inicialización diferida por sección.

import { fmtDate, todayISO } from './format.js';
import { createPoderCompra } from './poder-compra.js';
import { createTasas } from './tasas.js';
import { buildHash, parseHash, replaceHash } from './urlstate.js';

const views = {
  'poder-compra': {
    view: document.getElementById('view-poder'),
    tab: document.getElementById('tab-poder'),
    title: 'Pesos Reales — Poder de compra',
  },
  tasas: {
    view: document.getElementById('view-tasas'),
    tab: document.getElementById('tab-tasas'),
    title: 'Pesos Reales — Dónde guardar pesos',
  },
};

const controllers = {
  'poder-compra': createPoderCompra(),
  tasas: createTasas(),
};

const started = { 'poder-compra': false, tasas: false };
let currentTab = 'poder-compra';

/* ------------------------------- Tema ------------------------------- */

const themeMeta = document.getElementById('theme-color-meta');
const themeBtn = document.getElementById('theme-toggle');

function applyThemeLabel() {
  const dark = document.documentElement.classList.contains('dark');
  themeBtn.setAttribute('aria-label', dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
  themeBtn.title = dark ? 'Tema claro' : 'Tema oscuro';
  if (themeMeta) themeMeta.setAttribute('content', dark ? '#0f1115' : '#f8fafc');
}

applyThemeLabel();

themeBtn.addEventListener('click', () => {
  const dark = !document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark', dark);
  try {
    localStorage.setItem('pesos-reales:theme', dark ? 'dark' : 'light');
  } catch { /* sin persistencia */ }
  applyThemeLabel();
});

/* ------------------------------ Pestañas ----------------------------- */

function ensureStarted(tab) {
  if (started[tab]) return;
  started[tab] = true;
  controllers[tab].init();
}

function activate(tab, params, { apply = true } = {}) {
  if (!views[tab]) tab = 'poder-compra';

  for (const [key, v] of Object.entries(views)) {
    const active = key === tab;
    v.view.hidden = !active;
    v.tab.setAttribute('aria-selected', String(active));
    v.tab.tabIndex = active ? 0 : -1;
  }
  document.title = views[tab].title;
  currentTab = tab;

  // Solo aplicamos parámetros si el hash trae estado explícito; así cambiar de
  // pestaña con un enlace simple no pisa lo que el usuario ya había cargado.
  if (apply && params && [...params.keys()].length > 0) {
    controllers[tab].applyParams(params);
  }
  ensureStarted(tab);
  replaceHash(buildHash(tab, controllers[tab].getParams()));
}

// Navegación con teclado entre pestañas (patrón ARIA tablist).
function bindTabKeys() {
  const order = Object.keys(views);
  for (const key of order) {
    views[key].tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      let idx = order.indexOf(key);
      if (e.key === 'ArrowRight') idx = (idx + 1) % order.length;
      else if (e.key === 'ArrowLeft') idx = (idx - 1 + order.length) % order.length;
      else if (e.key === 'Home') idx = 0;
      else idx = order.length - 1;
      const next = order[idx];
      views[next].tab.focus();
      location.hash = buildHash(next, {});
    });
  }
}
bindTabKeys();

window.addEventListener('hashchange', () => {
  const parsed = parseHash();
  activate(parsed.tab, parsed.params, { apply: true });
});

/* ------------------------------ Arranque ----------------------------- */

const initial = parseHash();
activate(initial.tab, initial.params, { apply: true });

// Si la página vuelve del caché del navegador (bfcache), re-sincronizamos la pestaña.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    const parsed = parseHash();
    activate(parsed.tab || currentTab, parsed.params, { apply: false });
  }
});

// Fecha de consulta en el pie.
const footerUpdated = document.getElementById('footer-updated');
if (footerUpdated) {
  footerUpdated.textContent = `Consultado el ${fmtDate(todayISO())} desde tu navegador. Las series históricas quedan cacheadas localmente.`;
}
