// "Your activity" on the Studies page: the customer's own studies, consumers interviewed,
// follow-up questions and real shoppers, week by week, from their stored records.
// One series per chart, so no legend; the total sits in the title; hover a bar for its week.
import { esc, api } from './core.js';

const INK = '#171717', MUTED = '#737371', GRID = '#e4e4e1', BAR = '#2588fb';
let cached = null;

const fmtWeek = w => new Date(w + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

function bars(series, unit) {
  const W = 300, H = 120, pad = { l: 26, r: 6, t: 8, b: 20 };
  const max = Math.max(1, ...series.map(p => p.value));
  const step = (W - pad.l - pad.r) / series.length, bw = Math.max(4, Math.min(16, step - 6));
  const y = v => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const ticks = [0, max].filter((v, i, a) => a.indexOf(v) === i);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(unit)} per week">
    ${ticks.map(v => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/><text x="${pad.l - 5}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="${MUTED}">${v.toLocaleString()}</text>`).join('')}
    ${series.map((p, i) => {
      const x = pad.l + i * step + (step - bw) / 2, top = y(p.value), h = H - pad.b - top;
      const tip = `Week of ${fmtWeek(p.week)}: ${p.value.toLocaleString()} ${unit}`;
      // a hit area taller than the bar; the bar itself has rounded data ends and a square base on the axis
      return `<g data-tip="${esc(tip)}"><rect x="${pad.l + i * step}" y="${pad.t}" width="${step}" height="${H - pad.t - pad.b}" fill="transparent"/>
        ${p.value ? `<path d="M${x},${H - pad.b} V${top + Math.min(4, h)} q0,-${Math.min(4, h)} ${Math.min(4, bw / 2)},-${Math.min(4, h)} H${x + bw - Math.min(4, bw / 2)} q${Math.min(4, bw / 2)},0 ${Math.min(4, bw / 2)},${Math.min(4, h)} V${H - pad.b} Z" fill="${BAR}"/>` : ''}</g>`;
    }).join('')}
    <line x1="${pad.l}" x2="${W - pad.r}" y1="${H - pad.b}" y2="${H - pad.b}" stroke="${MUTED}"/>
    ${[0, series.length - 1].map(i => `<text x="${pad.l + i * step + step / 2}" y="${H - 6}" text-anchor="middle" font-size="9" fill="${MUTED}">${fmtWeek(series[i].week)}</text>`).join('')}
  </svg>`;
}

export async function usagePanel(el) {
  if (!el) return;
  try {
    if (!cached || Date.now() - cached.at > 30_000) cached = { at: Date.now(), u: await api('/api/v2/usage') };
  } catch { el.innerHTML = ''; return; }
  const u = cached.u;
  const charts = [
    ['studies', 'Studies run', 'studies'], ['consumers', 'Consumers interviewed', 'consumers'],
    ['questions', 'Follow-up questions asked', 'questions'], ['real_shoppers', 'Real shoppers who took your survey', 'real shoppers'],
  ].filter(([k]) => u.totals[k] > 0); // an empty chart says nothing: show only what has happened
  if (!charts.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h2 class="st-h2 section">Your activity</h2><p class="note">The last 12 weeks, from your own studies. Hover a bar to see its week.</p>
    <div class="grid${charts.length > 2 ? 4 : 2}" style="margin-top:12px">${charts.map(([k, title, unit]) => `<div class="card"><div class="label">${esc(title)}</div>
      <div class="kpi" style="margin:4px 0 6px"><span class="big" style="font-size:28px;color:${INK}">${u.totals[k].toLocaleString()}</span><span class="ci">in total</span></div>${bars(u[k], unit)}</div>`).join('')}</div>`;
}
