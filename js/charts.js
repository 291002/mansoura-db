// Minimal dependency-free SVG charts: line/area (crosshair tooltip), bars (per-mark tooltip), donut, sparkline.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
export const fmt = (v, d = 0) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const tfmt = (t, span) => { const d = new Date(t); return span > 2 * 864e5 ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };

let tip;
function tooltip() { if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip); } return tip; }
function showTip(html, x, y) { const t = tooltip(); t.innerHTML = html; t.style.display = 'block'; const r = t.getBoundingClientRect(); let L = x + 14, T = y + 14; if (L + r.width > innerWidth - 8) L = x - r.width - 14; if (T + r.height > innerHeight - 8) T = y - r.height - 14; t.style.left = L + 'px'; t.style.top = T + 'px'; }
export function hideTip() { if (tip) tip.style.display = 'none'; }

function niceScale(min, max, ticks = 4) {
  if (min === max) { max = min + 1; min = min - 1; }
  const span = max - min, step0 = span / ticks, mag = 10 ** Math.floor(Math.log10(step0)), n = step0 / mag;
  const step = (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step; const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10)); return { lo, hi, ticks: out, step };
}
function legend(host, series) {
  if (series.length < 2) return;
  const L = document.createElement('div'); L.className = 'chart-legend';
  L.innerHTML = series.map(s => `<span><i style="background:${s.color}${s.dash ? ';background:repeating-linear-gradient(90deg,' + s.color + ' 0 4px,transparent 4px 7px)' : ''}"></i>${s.name}</span>`).join('');
  host.appendChild(L);
}

// series: [{name,color,values:[{t,v}], dash?, area?}]
export function lineChart(host, { series, unit = '', digits = 1, yMin, yMax, height, refs = [], stacked = false, zeroBase = false }) {
  host.innerHTML = ''; host.classList.add('chart');
  const W = Math.max(host.clientWidth, 200), Hh = height || Math.max(host.clientHeight - (series.length > 1 ? 22 : 0), 60);
  const m = { l: 44, r: 12, t: 10, b: 22 };
  const all = series.flatMap(s => s.values.map(p => p.v)).filter(v => v != null);
  if (stacked) { const sums = series[0].values.map((_, i) => series.reduce((a, s) => a + (s.values[i]?.v || 0), 0)); all.push(...sums); }
  let lo = yMin ?? Math.min(...all, ...refs.map(r => r.v)), hi = yMax ?? Math.max(...all, ...refs.map(r => r.v));
  if (zeroBase || stacked) lo = Math.min(0, lo);
  const sc = niceScale(lo, hi);
  const t0 = series[0].values[0].t, t1 = series[0].values.at(-1).t, span = t1 - t0 || 1;
  const X = t => m.l + (t - t0) / span * (W - m.l - m.r), Y = v => m.t + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (Hh - m.t - m.b);
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, width: W, height: Hh, role: 'img' }, host);
  for (const v of sc.ticks) { el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'grid' }, svg); el('text', { x: m.l - 6, y: Y(v) + 3, class: 'ax', 'text-anchor': 'end' }, svg).textContent = fmt(v, sc.step < 1 ? (sc.step < 0.1 ? 2 : 1) : 0); }
  const nt = Math.min(6, Math.floor((W - m.l) / 70));
  for (let i = 0; i <= nt; i++) { const t = t0 + span * i / nt; el('text', { x: X(t), y: Hh - 6, class: 'ax', 'text-anchor': i === 0 ? 'start' : i === nt ? 'end' : 'middle' }, svg).textContent = tfmt(t, span); }
  for (const r of refs) { el('line', { x1: m.l, x2: W - m.r, y1: Y(r.v), y2: Y(r.v), class: 'ref' }, svg); el('text', { x: W - m.r - 2, y: Y(r.v) - 4, class: 'ax ref-l', 'text-anchor': 'end' }, svg).textContent = r.label; }
  const base = series[0].values.map(() => 0);
  series.forEach(s => {
    const pts = s.values.map((p, i) => { const v = p.v == null ? null : (stacked ? base[i] + p.v : p.v); return v == null ? null : [X(p.t), Y(v), i]; });
    const d = pts.filter(Boolean).map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
    if (stacked || s.area) {
      const bottom = stacked ? s.values.map((p, i) => [X(p.t), Y(base[i])]).reverse() : [[X(t1), Y(Math.max(sc.lo, 0))], [X(t0), Y(Math.max(sc.lo, 0))]];
      el('path', { d: d + bottom.map(p => 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('') + 'Z', fill: s.color, 'fill-opacity': stacked ? 0.55 : 0.14, stroke: 'none' }, svg);
    }
    el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-dasharray': s.dash ? '5 4' : '', 'stroke-linejoin': 'round' }, svg);
    if (stacked) s.values.forEach((p, i) => base[i] += p.v || 0);
  });
  const cross = el('line', { y1: m.t, y2: Hh - m.b, class: 'cross', visibility: 'hidden' }, svg);
  const dots = series.map(s => el('circle', { r: 4, fill: s.color, stroke: 'var(--panel)', 'stroke-width': 2, visibility: 'hidden' }, svg));
  const hit = el('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: Hh, fill: 'transparent' }, svg);
  hit.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width;
    const vals = series[0].values; let i = Math.round((x - m.l) / (W - m.l - m.r) * (vals.length - 1)); i = Math.max(0, Math.min(vals.length - 1, i));
    const t = vals[i].t; cross.setAttribute('x1', X(t)); cross.setAttribute('x2', X(t)); cross.setAttribute('visibility', 'visible');
    let acc = 0;
    series.forEach((s, k) => { const v = s.values[i]?.v; if (v == null) { dots[k].setAttribute('visibility', 'hidden'); return; } acc += v; dots[k].setAttribute('cx', X(t)); dots[k].setAttribute('cy', Y(stacked ? acc : v)); dots[k].setAttribute('visibility', 'visible'); });
    const rows = series.map(s => `<div><i style="background:${s.color}"></i>${s.name}<b>${fmt(s.values[i]?.v, digits)} ${unit}</b></div>`).join('');
    showTip(`<div class="tt-h">${new Date(t).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>${rows}${stacked ? `<div class="tt-sum">Total<b>${fmt(acc, digits)} ${unit}</b></div>` : ''}`, e.clientX, e.clientY);
  });
  hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); hideTip(); });
  legend(host, series);
}

// labels: [..], series: [{name,color,values:[..]}]
export function barChart(host, { labels, series, unit = '', digits = 0, stacked = false, height, refs = [], horizontal = false }) {
  host.innerHTML = ''; host.classList.add('chart');
  const W = Math.max(host.clientWidth, 200), Hh = height || Math.max(host.clientHeight - (series.length > 1 ? 22 : 0), 60);
  const m = { l: horizontal ? 74 : 44, r: 12, t: 10, b: 22 };
  const totals = labels.map((_, i) => stacked ? series.reduce((a, s) => a + (s.values[i] || 0), 0) : Math.max(...series.map(s => s.values[i] || 0)));
  const sc = niceScale(0, Math.max(...totals, ...refs.map(r => r.v), 1e-6));
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, width: W, height: Hh, role: 'img' }, host);
  const n = labels.length, band = ((horizontal ? Hh - m.t - m.b : W - m.l - m.r)) / n, gw = Math.min(band * 0.72, 46);
  const len = horizontal ? (W - m.l - m.r) : (Hh - m.t - m.b);
  const V = v => v / sc.hi * len;
  for (const v of sc.ticks) { if (horizontal) { const x = m.l + V(v); el('line', { x1: x, x2: x, y1: m.t, y2: Hh - m.b, class: 'grid' }, svg); el('text', { x, y: Hh - 6, class: 'ax', 'text-anchor': 'middle' }, svg).textContent = fmt(v); } else { const y = Hh - m.b - V(v); el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'grid' }, svg); el('text', { x: m.l - 6, y: y + 3, class: 'ax', 'text-anchor': 'end' }, svg).textContent = fmt(v, sc.step < 1 ? 1 : 0); } }
  const every = Math.ceil(n / Math.max(1, Math.floor((horizontal ? Hh : W) / (horizontal ? 18 : 46))));
  labels.forEach((lab, i) => {
    const c = (horizontal ? m.t : m.l) + band * (i + 0.5);
    if (i % every === 0) { if (horizontal) el('text', { x: m.l - 6, y: c + 3, class: 'ax', 'text-anchor': 'end' }, svg).textContent = lab; else el('text', { x: c, y: Hh - 6, class: 'ax', 'text-anchor': 'middle' }, svg).textContent = lab; }
    let acc = 0; const per = stacked ? gw : gw / series.length;
    series.forEach((s, k) => {
      const v = s.values[i] || 0; if (v <= 0) return; const L = V(v), start = stacked ? V(acc) : 0; acc += v;
      const off = stacked ? 0 : (k - (series.length - 1) / 2) * per;
      const gap = stacked && acc - v > 0 ? 1 : 0;
      const r = horizontal ? el('rect', { x: m.l + start + gap, y: c - per / 2 + off + 1, width: Math.max(L - gap, 1), height: Math.max(per - 2, 2), rx: 2, fill: s.color }, svg)
        : el('rect', { x: c - per / 2 + off + 1, y: Hh - m.b - start - L, width: Math.max(per - 2, 2), height: Math.max(L - gap, 1), rx: 2, fill: s.color }, svg);
      r.addEventListener('pointermove', e => showTip(`<div class="tt-h">${lab}</div>${series.map(z => `<div><i style="background:${z.color}"></i>${z.name}<b>${fmt(z.values[i], digits)} ${unit}</b></div>`).join('')}${stacked && series.length > 1 ? `<div class="tt-sum">Total<b>${fmt(totals[i], digits)} ${unit}</b></div>` : ''}`, e.clientX, e.clientY));
      r.addEventListener('pointerleave', hideTip);
    });
  });
  for (const r of refs) { if (horizontal) { const x = m.l + V(r.v); el('line', { x1: x, x2: x, y1: m.t, y2: Hh - m.b, class: 'ref' }, svg); } else { const y = Hh - m.b - V(r.v); el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'ref' }, svg); el('text', { x: W - m.r - 2, y: y - 4, class: 'ax ref-l', 'text-anchor': 'end' }, svg).textContent = r.label; } }
  legend(host, series);
}

export function donut(host, { items, center = '', sub = '', unit = '' }) {
  host.innerHTML = ''; host.classList.add('chart', 'donut-wrap');
  const S = Math.min(host.clientHeight || 150, 170), R = S / 2 - 4, r0 = R * 0.66;
  const svg = el('svg', { viewBox: `0 0 ${S} ${S}`, width: S, height: S }, host);
  const tot = items.reduce((a, b) => a + b.value, 0) || 1; let a0 = -Math.PI / 2;
  for (const it of items) {
    const a1 = a0 + 2 * Math.PI * it.value / tot, gap = 0.012, s0 = a0 + gap, s1 = Math.max(a1 - gap, s0 + 0.001), large = s1 - s0 > Math.PI ? 1 : 0, cx = S / 2;
    const p = (ang, rad) => `${cx + rad * Math.cos(ang)} ${cx + rad * Math.sin(ang)}`;
    const path = el('path', { d: `M${p(s0, R)} A${R} ${R} 0 ${large} 1 ${p(s1, R)} L${p(s1, r0)} A${r0} ${r0} 0 ${large} 0 ${p(s0, r0)}Z`, fill: it.color }, svg);
    path.addEventListener('pointermove', e => showTip(`<div class="tt-h">${it.name}</div><div>${fmt(it.value)} ${unit}<b>${fmt(100 * it.value / tot, 1)} %</b></div>`, e.clientX, e.clientY));
    path.addEventListener('pointerleave', hideTip); a0 = a1;
  }
  el('text', { x: S / 2, y: S / 2 + 2, class: 'donut-c', 'text-anchor': 'middle' }, svg).textContent = center;
  el('text', { x: S / 2, y: S / 2 + 18, class: 'ax', 'text-anchor': 'middle' }, svg).textContent = sub;
  const L = document.createElement('div'); L.className = 'donut-legend';
  L.innerHTML = items.map(it => `<div><i style="background:${it.color}"></i><span>${it.name}</span><b>${fmt(it.value)} ${unit}</b><em>${fmt(100 * it.value / tot, 0)}%</em></div>`).join('');
  host.appendChild(L);
}

export function sparkline(host, values, color = 'var(--accent)', { height = 34, fill = true } = {}) {
  host.innerHTML = '';
  const W = Math.max(host.clientWidth, 80), Hh = height, v = values.filter(x => x != null);
  if (!v.length) return; const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
  const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, width: W, height: Hh, preserveAspectRatio: 'none' }, host);
  const pts = values.map((x, i) => [i / (values.length - 1) * W, Hh - 3 - ((x ?? lo) - lo) / sp * (Hh - 6)]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  if (fill) el('path', { d: d + `L${W} ${Hh}L0 ${Hh}Z`, fill: color, 'fill-opacity': 0.12 }, svg);
  el('path', { d, fill: 'none', stroke: color, 'stroke-width': 1.6 }, svg);
  const last = pts.at(-1); el('circle', { cx: last[0] - 2, cy: last[1], r: 2.6, fill: color }, svg);
}
