// Tiny SVG chart helpers. Every mark carries data-tip for the hover tooltip;
// text uses ink colours, series colour only marks identity.
import { esc, SEG_COLORS } from './core.js';

const INK = '#171717', MUTED = '#737371', GRID = '#e4e4e1', MARK = '#171717';
// Values from the server can be missing, NaN or out of range; marks are kept on the chart instead of flying off it.
const fin = v => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Place centroid labels inside the chart and without overlap: centred on the segment, kept within the
 *  plot area, and nudged down (or up, near the bottom) when they collide with one already placed. */
function placeLabels(cents, names, X, Y, width, height) {
  const placed = [], h = 20;
  const inside = (x, y, w) => [Math.max(2, Math.min(width - w - 2, x)), Math.max(2, Math.min(height - h - 2, y))];
  const hits = (x, y, w) => placed.some(p => x < p.x + p.w + 4 && p.x < x + w + 4 && y < p.y + p.h + 3 && p.y < y + h + 3);
  return cents.map((c, s) => {
    if (!c || !names[s]) return null;
    const w = names[s].length * 6.4 + 24; // 11px semibold text, dot and padding
    let [x, y] = inside(X(c.x) - w / 2, Y(c.y) - h / 2, w);
    for (let t = 1; t < 16 && hits(x, y, w); t++) [x, y] = inside(x, Y(c.y) - h / 2 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * (h + 4), w);
    placed.push({ x, y, w, h });
    return { x, y, w, s };
  });
}
const labelSvg = (L, names) => L.map(l => l ? `<g><rect x="${l.x}" y="${l.y + 1}" rx="10" height="20" width="${l.w}" fill="#000" fill-opacity=".08"/><rect x="${l.x}" y="${l.y}" rx="10" height="20" width="${l.w}" fill="#fff" stroke="#cfcfca"/><circle cx="${l.x + 9}" cy="${l.y + 10}" r="4" fill="${SEG_COLORS[l.s % SEG_COLORS.length]}"/><text x="${l.x + 18}" y="${l.y + 14}" font-size="11" font-weight="600" fill="${INK}">${esc(names[l.s])}</text></g>` : '').join('');

/** Horizontal estimate rows with CI whiskers on a fixed scale. */
export function ciRows(rows, { min = 1, max = 5, fmt = v => v.toFixed(2), width = 520, ref = null } = {}) {
  if (!(Number.isFinite(min) && Number.isFinite(max) && max > min)) { min = 0; max = 1; }
  rows = rows.map(r => { const value = fin(r.value), lo = fin(r.lo), hi = fin(r.hi); return { ...r, value: value == null ? null : clamp(value, min, max), lo: lo == null || hi == null ? null : clamp(lo, min, max), hi: lo == null || hi == null ? null : clamp(hi, min, max), raw: value }; });
  const lw = Math.max(150, Math.min(260, Math.max(...rows.map(r => String(r.label).length)) * 6.6 + 14)), rw = 64, pw = width - lw - rw, rh = 34;
  const x = v => lw + ((v - min) / (max - min)) * pw;
  const h = rows.length * rh + 22;
  const ticks = [];
  for (let t = min; t <= max + 1e-9; t += (max - min) / 4) ticks.push(t);
  return `<svg class="chart" style="max-width:${Math.round(width*1.25)}px" viewBox="0 0 ${width} ${h}" role="img" aria-label="Estimates with 95% intervals">
    ${ticks.map(t => `<line x1="${x(t)}" x2="${x(t)}" y1="4" y2="${h - 18}" stroke="${GRID}"/><text x="${x(t)}" y="${h - 4}" text-anchor="middle" font-size="10" fill="${MUTED}">${fmt(t)}</text>`).join('')}
    ${ref != null ? `<line x1="${x(ref)}" x2="${x(ref)}" y1="4" y2="${h - 18}" stroke="${MUTED}" stroke-dasharray="3 3"/>` : ''}
    ${rows.map((r, i) => {
      const y = 8 + i * rh + rh / 2, c = r.color || MARK;
      if (r.value == null) return `<text x="0" y="${y + 4}" font-size="12" fill="${INK}">${esc(r.label)}</text>`;
      return `<g data-tip="${esc(r.label)}: ${fmt(r.raw)} (95% CI ${r.lo != null ? fmt(r.lo) : 'n/a'} to ${r.hi != null ? fmt(r.hi) : 'n/a'})${r.n ? ', n=' + r.n : ''}">
        <rect x="0" y="${y - rh / 2}" width="${width}" height="${rh}" fill="transparent"/>
        <text x="0" y="${y + 4}" font-size="12" fill="${INK}">${esc(r.label)}</text>
        <line x1="${x(min)}" x2="${x(r.value)}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="6" stroke-linecap="round" opacity=".22"/>
        ${r.lo != null ? `<line x1="${x(r.lo)}" x2="${x(r.hi)}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="2"/><line x1="${x(r.lo)}" x2="${x(r.lo)}" y1="${y - 5}" y2="${y + 5}" stroke="${c}" stroke-width="2"/><line x1="${x(r.hi)}" x2="${x(r.hi)}" y1="${y - 5}" y2="${y + 5}" stroke="${c}" stroke-width="2"/>` : ''}
        <circle cx="${x(r.value)}" cy="${y}" r="5.5" fill="${c}" stroke="#fff" stroke-width="2"/>
        <text x="${width}" y="${y + 4}" font-size="12" font-weight="600" text-anchor="end" fill="${INK}">${fmt(r.raw)}</text></g>`;
    }).join('')}</svg>`;
}

/** Likert distribution (pmf over 1..5) as a 100% stacked bar, diverging grey→ink. */
export function pmfBar(pmf, label = '') {
  pmf = (Array.isArray(pmf) ? pmf : []).map(p => clamp(fin(p) ?? 0, 0, 1));
  const cols = ['#c9c9c5', '#dededa', '#eeeeea', '#6f6f6b', '#171717'];
  let acc = 0;
  return `<div class="pmf" data-tip="${esc(label)} ${pmf.map((p, i) => `${i + 1}: ${Math.round(p * 100)}%`).join(' · ')}">${pmf.map((p, i) => { const s = `<span style="left:${acc * 100}%;width:${p * 100}%;background:${cols[i]}"></span>`; acc += p; return s; }).join('')}</div>`;
}

/** Segment x metric heatmap with values printed (sequential single hue). */
export function heatmap(rowLabels, colLabels, values, { min = 1, max = 5, fmt = v => v.toFixed(2), rowColors = [] } = {}) {
  values = values.map(row => row.map(fin));
  const shade = v => { if (v == null) return '#f3f3f0'; const t = Math.max(0, Math.min(1, (v - min) / (max - min))); return `rgba(37,136,251,${0.08 + 0.72 * t})`; };
  const ink = v => (v != null && (v - min) / (max - min || 1) > 0.85 ? '#fff' : INK);
  return `<div class="heat" style="grid-template-columns:minmax(150px,1.3fr) repeat(${colLabels.length},minmax(64px,1fr))">
    <span></span>${colLabels.map(c => `<span class="heat-h">${esc(c)}</span>`).join('')}
    ${rowLabels.map((r, i) => `<span class="heat-r">${rowColors[i] ? `<i style="background:${rowColors[i]}"></i>` : ''}${esc(r)}</span>${values[i].map((v, j) => `<span class="heat-c" style="background:${shade(v)};color:${ink(v)}" data-tip="${esc(r)} · ${esc(colLabels[j])}: ${v == null ? 'no data' : fmt(v)}">${v == null ? 'n/a' : fmt(v)}</span>`).join('')}`).join('')}
  </div>`;
}

/** PCA market map: dots coloured by segment, with segment-name labels at centroids. */
export function marketMap(points, names, { width = 560, height = 360, highlight = null } = {}) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const pad = 18, [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const X = v => pad + ((v - x0) / (x1 - x0 || 1)) * (width - 2 * pad), Y = v => height - pad - ((v - y0) / (y1 - y0 || 1)) * (height - 2 * pad);
  const cents = names.map((_, s) => { const g = points.filter(p => p.s === s); return g.length ? { x: g.reduce((a, p) => a + p.x, 0) / g.length, y: g.reduce((a, p) => a + p.y, 0) / g.length } : null; });
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Market map of consumers by segment">
    <line x1="${X(0)}" x2="${X(0)}" y1="0" y2="${height}" stroke="${GRID}"/><line x1="0" x2="${width}" y1="${Y(0)}" y2="${Y(0)}" stroke="${GRID}"/>
    ${points.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${highlight === null || highlight === p.s ? 3.2 : 2.2}" fill="${SEG_COLORS[p.s % SEG_COLORS.length]}" opacity="${highlight === null || highlight === p.s ? .7 : .12}"/>`).join('')}
    ${labelSvg(placeLabels(cents, names, X, Y, width, height), names)}
  </svg>`;
}

/** Study respondents on the market map, coloured by purchase intent (single-hue sequential, light→dark blue). Market agents sit behind in grey for context. */
export function intentMap(points, market, names, { width = 560, height = 360 } = {}) {
  const all = [...market, ...points], xs = all.map(p => p.x), ys = all.map(p => p.y);
  const pad = 18, [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const X = v => pad + ((v - x0) / (x1 - x0 || 1)) * (width - 2 * pad), Y = v => height - pad - ((v - y0) / (y1 - y0 || 1)) * (height - 2 * pad);
  const ramp = ['#d6e8fe', '#9ccafd', '#5aa6fc', '#2588fb', '#0f5fc0'];
  const col = v => ramp[Math.max(0, Math.min(4, Math.round(fin(v) ?? 3) - 1))];
  const cents = names.map((_, s) => { const g = market.filter(p => p.s === s); return g.length ? { x: g.reduce((a, p) => a + p.x, 0) / g.length, y: g.reduce((a, p) => a + p.y, 0) / g.length } : null; });
  return `<svg class="chart" viewBox="0 0 ${width} ${height + 40}" role="img" aria-label="Respondents on the market map coloured by purchase intent">
    <line x1="${X(0)}" x2="${X(0)}" y1="0" y2="${height}" stroke="${GRID}"/><line x1="0" x2="${width}" y1="${Y(0)}" y2="${Y(0)}" stroke="${GRID}"/>
    ${market.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="1.8" fill="#d4d4d0" opacity=".6"/>`).join('')}
    ${points.map(p => `<circle data-tip="${esc(names[p.s] || '')}: purchase intent ${p.pi.toFixed(2)}" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4.5" fill="${col(p.pi)}" stroke="#fff" stroke-width="1.2"/>`).join('')}
    ${labelSvg(placeLabels(cents, names, X, Y, width, height), names)}
    <g transform="translate(0 ${height + 10})"><text x="0" y="10" font-size="11" fill="${MUTED}">Purchase intent</text>
    ${ramp.map((c, i) => `<rect x="${96 + i * 34}" y="1" width="32" height="11" rx="3" fill="${c}"/><text x="${112 + i * 34}" y="24" font-size="10" text-anchor="middle" fill="${MUTED}">${i + 1}</text>`).join('')}</g>
  </svg>`;
}

/** Diverging trait bars (z-scores) for one segment. */
export function traitBars(items, { width = 340 } = {}) {
  const lw = 150, pw = width - lw - 8, mid = lw + pw / 2, s = pw / 2 / 1.5, rh = 22;
  return `<svg class="chart" viewBox="0 0 ${width} ${items.length * rh + 6}" role="img" aria-label="Trait profile versus market average">
    <line x1="${mid}" x2="${mid}" y1="0" y2="${items.length * rh}" stroke="${MUTED}"/>
    ${items.map((it, i) => { it = { ...it, z: fin(it.z) ?? 0 }; const v = Math.max(-1.5, Math.min(1.5, it.z)), y = i * rh + 4, w = Math.abs(v) * s;
      return `<g data-tip="${esc(it.label)}: ${it.z >= 0 ? '+' : ''}${it.z.toFixed(2)} SD vs market average"><text x="0" y="${y + 12}" font-size="11" fill="${INK}">${esc(it.label)}</text>
      <rect x="${v >= 0 ? mid + 1 : mid - w - 1}" y="${y + 3}" width="${Math.max(2, w)}" height="12" rx="3" fill="${v >= 0 ? '#2588fb' : '#ff821b'}"/></g>`; }).join('')}
  </svg>`;
}

/** Simple share bar (e.g. segment mix), each part labelled in the legend below. */
export function shareBar(parts, { compact = false } = {}) {
  parts = parts.map(p => ({ ...p, value: clamp(fin(p.value) ?? 0, 0, 1) }));
  return `<div class="sharebar">${parts.filter(p => p.value > 0).map(p => `<span style="flex:${p.value};background:${p.color}" data-tip="${esc(p.label)}: ${Math.round(p.value * 100)}%"></span>`).join('')}</div>
  ${compact ? '' : `<div class="legend">${parts.map(p => `<span><i style="background:${p.color}"></i>${esc(p.label)} <b>${Math.round(p.value * 100)}%</b></span>`).join('')}</div>`}`;
}

/** Claim funnel: noticed -> understood -> believed, as horizontal bars per claim. */
export function funnel(steps) {
  steps = steps.map(s => { const v = fin(s.value), lo = fin(s.lo), hi = fin(s.hi); return { ...s, value: v == null ? null : clamp(v, 0, 1), lo: lo == null || hi == null ? null : clamp(lo, 0, 1), hi: lo == null || hi == null ? null : clamp(hi, 0, 1) }; });
  return `<div class="funnel">${steps.map(s => `<div class="funnel-step" data-tip="${esc(s.label)}: ${s.value == null ? 'n/a' : Math.round(s.value * 100) + '%'}${s.lo != null ? ` (95% CI ${Math.round(s.lo * 100)} to ${Math.round(s.hi * 100)}%)` : ''}"><span class="funnel-l">${esc(s.label)}</span><span class="funnel-track"><span style="width:${(s.value ?? 0) * 100}%"></span>${s.lo != null ? `<em style="left:${s.lo * 100}%;width:${(s.hi - s.lo) * 100}%"></em>` : ''}</span><b>${s.value == null ? 'n/a' : Math.round(s.value * 100) + '%'}</b></div>`).join('')}</div>`;
}

export function installTooltip() {
  const tip = document.createElement('div');
  tip.className = 'st-tip'; tip.hidden = true; document.body.append(tip);
  document.addEventListener('pointerover', e => { const t = e.target.closest?.('[data-tip]'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; });
  document.addEventListener('pointermove', e => { if (!tip.hidden) { tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 16) + 'px'; } });
}
