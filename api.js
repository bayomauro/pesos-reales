// Cliente HTTP mínimo para ArgentinaDatos con caché en memoria y localStorage.
// Si la red falla, devuelve el último dato cacheado (aunque esté vencido).

const API_BASE = 'https://api.argentinadatos.com/v1';
const CACHE_PREFIX = 'pesos-reales:cache:';
const memory = new Map();
const inflight = new Map();

function readCache(path) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + path);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.t !== 'number' || !('d' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(path, data) {
  try {
    localStorage.setItem(CACHE_PREFIX + path, JSON.stringify({ t: Date.now(), d: data }));
  } catch {
    // Cuota llena: limpiamos solo nuestras claves y reintentamos una vez.
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith(CACHE_PREFIX)) localStorage.removeItem(key);
      }
      localStorage.setItem(CACHE_PREFIX + path, JSON.stringify({ t: Date.now(), d: data }));
    } catch {
      // Sin caché persistente; seguimos con la caché en memoria.
    }
  }
}

export function getJSON(path, { ttl = 60 * 60 * 1000, force = false } = {}) {
  if (!force && memory.has(path)) return Promise.resolve(memory.get(path));

  const cached = readCache(path);
  if (!force && cached && Date.now() - cached.t < ttl) {
    memory.set(path, cached.d);
    return Promise.resolve(cached.d);
  }

  if (!force && inflight.has(path)) return inflight.get(path);

  const request = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(API_BASE + path, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      memory.set(path, data);
      writeCache(path, data);
      return data;
    } catch (err) {
      if (cached) {
        memory.set(path, cached.d);
        return cached.d;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      inflight.delete(path);
    }
  })();

  inflight.set(path, request);
  return request;
}

export function clearMemoryCache() {
  memory.clear();
}
