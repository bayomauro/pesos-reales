// Estado en la URL: #tab?param=valor&...
export const TABS = ['poder-compra', 'tasas'];

export function parseHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return { tab: 'poder-compra', params: new URLSearchParams() };
  const qIndex = raw.indexOf('?');
  const tab = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
  const query = qIndex >= 0 ? raw.slice(qIndex + 1) : '';
  return {
    tab: TABS.includes(tab) ? tab : 'poder-compra',
    params: new URLSearchParams(query),
  };
}

export function buildHash(tab, params = {}) {
  const usp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    usp.set(key, String(value));
  }
  const q = usp.toString();
  return `#${tab}${q ? `?${q}` : ''}`;
}

export function replaceHash(hash) {
  try {
    history.replaceState(null, '', hash);
  } catch {
    // Algunos entornos embebidos no permiten history; ignoramos.
  }
}
