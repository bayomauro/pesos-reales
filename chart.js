// Gráfico de línea en SVG puro: sin dependencias, responsive, con tooltip al pasar
// el mouse o tocar. Escala al ancho del contenedor manteniendo proporción.

const W = 760;
const H = 320;
const PAD = { top: 18, right: 18, bottom: 38, left: 68 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

const fDateShort = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fDateMonth = new Intl.DateTimeFormat('es-AR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const fDateDayMonth = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function niceStep(raw) {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const frac = raw / base;
  let nice;
  if (frac <= 1) nice = 1;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 5) nice = 5;
  else nice = 10;
  return nice * base;
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function xLabelFormatter(t0, t1) {
  const spanDays = (t1 - t0) / 86400000;
  const sameYear = new Date(t0).getUTCFullYear() === new Date(t1).getUTCFullYear();
  if (spanDays > 500) return (t) => fDateMonth.format(new Date(t));
  if (spanDays > 45 || !sameYear) return (t) => fDateShort.format(new Date(t));
  return (t) => fDateDayMonth.format(new Date(t));
}

export function renderLineChart(container, { points, label = '', yFormat = String, yTickFormat = String }) {
  if (!Array.isArray(points) || points.length === 0) {
    container.innerHTML = '<p class="chart-empty">No hay datos para el rango elegido.</p>';
    return;
  }

  const clean = points.filter((p) => Number.isFinite(p.t) && Number.isFinite(p.y)).sort((a, b) => a.t - b.t);
  if (!clean.length) {
    container.innerHTML = '<p class="chart-empty">No hay datos para el rango elegido.</p>';
    return;
  }

  const first = clean[0];
  const last = clean[clean.length - 1];
  const ys = clean.map((p) => p.y);
  let yMin = Math.min(...ys);
  let yMax = Math.max(...ys);
  if (yMin === yMax) {
    const delta = Math.abs(yMin) * 0.05 || 1;
    yMin -= delta;
    yMax += delta;
  }
  const rawRange = yMax - yMin;
  const step = niceStep(rawRange / 4);
  const niceMin = Math.floor(yMin / step) * step;
  const niceMax = Math.ceil(yMax / step) * step;
  const domainMin = yMin >= 0 && niceMin < 0 ? 0 : niceMin;
  const domainMax = niceMax;
  const domainRange = domainMax - domainMin || 1;

  const t0 = first.t;
  const t1 = last.t;
  const tRange = t1 - t0;
  const xOf = (t) => (tRange === 0 ? PAD.left + PLOT_W / 2 : PAD.left + ((t - t0) / tRange) * PLOT_W);
  const yOf = (y) => PAD.top + PLOT_H - ((y - domainMin) / domainRange) * PLOT_H;

  const coords = clean.map((p) => ({ x: xOf(p.t), y: yOf(p.y), p }));
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' ');
  const baseY = PAD.top + PLOT_H;
  const areaPath = coords.length > 1
    ? `${linePath} L${coords[coords.length - 1].x.toFixed(2)},${baseY} L${coords[0].x.toFixed(2)},${baseY} Z`
    : '';

  // Ticks Y
  const yTicks = [];
  for (let v = domainMin; v <= domainMax + step * 1e-6; v += step) {
    yTicks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  }

  // Ticks X: hasta 5, sin pisar bordes
  const xFmt = xLabelFormatter(t0, t1);
  const xTickCount = 5;
  const xTicks = [];
  if (clean.length === 1) {
    xTicks.push({ x: coords[0].x, text: xFmt(t0), anchor: 'middle' });
  } else {
    for (let i = 0; i < xTickCount; i++) {
      const ratio = i / (xTickCount - 1);
      const t = t0 + ratio * tRange;
      let anchor = 'middle';
      if (i === 0) anchor = 'start';
      if (i === xTickCount - 1) anchor = 'end';
      xTicks.push({ x: PAD.left + ratio * PLOT_W, text: xFmt(t), anchor });
    }
  }

  const yGrid = yTicks
    .map((v) => {
      const y = yOf(v);
      return `<line x1="${PAD.left}" y1="${y.toFixed(2)}" x2="${W - PAD.right}" y2="${y.toFixed(2)}" class="chart-grid-line"/>`
        + `<text x="${PAD.left - 10}" y="${(y + 4).toFixed(2)}" text-anchor="end" class="chart-tick">${esc(yTickFormat(v))}</text>`;
    })
    .join('');

  const xAxis = xTicks
    .map((tk) => `<text x="${tk.x.toFixed(2)}" y="${H - 12}" text-anchor="${tk.anchor}" class="chart-tick">${esc(tk.text)}</text>`)
    .join('');

  const ariaLabel = `${label}. Desde ${yFormat(first.y)} (${first.label || ''}) hasta ${yFormat(last.y)} (${last.label || ''}). Mínimo ${yFormat(Math.min(...ys))}, máximo ${yFormat(Math.max(...ys))}.`;

  container.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(ariaLabel)}">
      ${yGrid}
      ${xAxis}
      ${areaPath ? `<path d="${areaPath}" fill="var(--chart-fill)"/>` : ''}
      <path d="${linePath}" fill="none" stroke="var(--chart-line)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${clean.length === 1 ? `<circle cx="${coords[0].x.toFixed(2)}" cy="${coords[0].y.toFixed(2)}" r="5" fill="var(--chart-line)" stroke="var(--bg-elev)" stroke-width="2"/>` : ''}
      <line class="chart-cross" x1="0" y1="${PAD.top}" x2="0" y2="${baseY}" hidden/>
      <circle class="chart-focus" cx="0" cy="0" r="5" fill="var(--chart-line)" stroke="var(--bg-elev)" stroke-width="2" hidden/>
      <rect class="chart-hit" x="${PAD.left}" y="${PAD.top}" width="${PLOT_W}" height="${PLOT_H}" fill="transparent" tabindex="-1"/>
    </svg>
    <div class="chart-tip" hidden></div>
  `;

  const svg = container.querySelector('svg');
  const cross = container.querySelector('.chart-cross');
  const focus = container.querySelector('.chart-focus');
  const hit = container.querySelector('.chart-hit');
  const tip = container.querySelector('.chart-tip');

  function showAt(index) {
    const c = coords[Math.max(0, Math.min(coords.length - 1, index))];
    cross.setAttribute('x1', c.x.toFixed(2));
    cross.setAttribute('x2', c.x.toFixed(2));
    cross.removeAttribute('hidden');
    focus.setAttribute('cx', c.x.toFixed(2));
    focus.setAttribute('cy', c.y.toFixed(2));
    focus.removeAttribute('hidden');

    tip.innerHTML = `<strong>${esc(yFormat(c.p.y))}</strong><span>${esc(c.p.label || '')}</span>`;
    tip.hidden = false;

    const rect = svg.getBoundingClientRect();
    const wrapRect = container.getBoundingClientRect();
    if (!rect.width) return;
    const svgOffsetX = rect.left - wrapRect.left;
    const svgOffsetY = rect.top - wrapRect.top;
    const px = svgOffsetX + (c.x / W) * rect.width;
    const py = svgOffsetY + (c.y / H) * rect.height;

    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;
    let left = px - tipW / 2;
    left = Math.max(4, Math.min(wrapRect.width - tipW - 4, left));
    let top = py - tipH - 12;
    if (top < 4) top = py + 14;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  function hide() {
    cross.setAttribute('hidden', '');
    focus.setAttribute('hidden', '');
    tip.hidden = true;
  }

  function onPointer(ev) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((ev.clientX - rect.left) / rect.width) * W;
    if (tRange === 0) {
      showAt(0);
      return;
    }
    // Buscar el punto con x más cercana.
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].x - svgX);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    showAt(best);
  }

  hit.addEventListener('pointermove', onPointer);
  hit.addEventListener('pointerdown', onPointer);
  hit.addEventListener('pointerleave', hide);

  // Mostrar el último valor por defecto si hay un solo punto.
  if (clean.length === 1) {
    tip.hidden = true;
  }
}
