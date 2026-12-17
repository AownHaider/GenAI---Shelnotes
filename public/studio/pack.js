// Computed pack analysis (no AI): spectral-residual saliency (Hou & Zhang, 2007),
// clutter (edge density), colour complexity, figure-ground contrast (ΔE76 in
// CIELAB), detail surviving at shelf distance, and attention hotspots.
import { esc } from './core.js';

function fft1d(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI / len) * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
function fft2d(re, im, n, inv) {
  const r = new Float64Array(n), c = new Float64Array(n);
  for (let y = 0; y < n; y++) { for (let x = 0; x < n; x++) { r[x] = re[y * n + x]; c[x] = im[y * n + x]; } fft1d(r, c, inv); for (let x = 0; x < n; x++) { re[y * n + x] = r[x]; im[y * n + x] = c[x]; } }
  for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) { r[y] = re[y * n + x]; c[y] = im[y * n + x]; } fft1d(r, c, inv); for (let y = 0; y < n; y++) { re[y * n + x] = r[y]; im[y * n + x] = c[y]; } }
}
function boxBlur(a, n, rad) {
  const out = new Float64Array(a.length);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0, k = 0;
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < n && xx >= 0 && xx < n) { s += a[yy * n + xx]; k++; } }
    out[y * n + x] = s / k;
  }
  return out;
}

function pixels(img, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
const lum = (d, i) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
function lab(r, g, b) {
  const f = v => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, Y = R * 0.2126 + G * 0.7152 + B * 0.0722, Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const g3 = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  X = g3(X); Y = g3(Y); Z = g3(Z);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}

/**
 * Spectral-residual saliency (Hou & Zhang 2007) run on the three CIELAB channels and summed,
 * so colour pop-out counts, not just brightness edges. Two standard corrections:
 * a border fade (the FFT wraps around, which fakes saliency at the image edges) and a
 * centre bias (people look at the middle of an object first; Tatler 2007, Judd et al. 2009).
 */
function saliency(img) {
  const n = 64, d = pixels(img, n, n);
  const labs = Array.from({ length: n * n }, (_, i) => lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
  const total = new Float64Array(n * n);
  for (let ch = 0; ch < 3; ch++) {
    const re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) re[i] = labs[i][ch] / (ch === 0 ? 100 : 128);
    fft2d(re, im, n, false);
    const logA = new Float64Array(n * n), ph = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) { logA[i] = Math.log(Math.hypot(re[i], im[i]) + 1e-9); ph[i] = Math.atan2(im[i], re[i]); }
    const avg = boxBlur(logA, n, 1);
    for (let i = 0; i < n * n; i++) { const m = Math.exp(logA[i] - avg[i]); re[i] = m * Math.cos(ph[i]); im[i] = m * Math.sin(ph[i]); }
    fft2d(re, im, n, true);
    const ss = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) ss[i] = re[i] * re[i] + im[i] * im[i];
    const mx = Math.max(...ss) || 1;
    for (let i = 0; i < n * n; i++) total[i] += ss[i] / mx * (ch === 0 ? 1 : 0.7);
  }
  let s = boxBlur(boxBlur(total, n, 2), n, 2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const edge = Math.min(1, Math.min(x, y, n - 1 - x, n - 1 - y) / 4);
    const dx = (x + 0.5) / n - 0.5, dy = (y + 0.5) / n - 0.5;
    const centre = Math.exp(-(dx * dx + dy * dy) / (2 * 0.3 * 0.3));
    s[y * n + x] *= edge * (0.45 + 0.55 * centre);
  }
  const mx = Math.max(...s);
  for (let i = 0; i < n * n; i++) s[i] /= mx || 1;
  return { s, n };
}

export async function packAnalysis(src, visualEl, metricsEl, claims = []) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const { s, n } = saliency(img);
  // overlay
  const W = Math.min(520, img.naturalWidth), H = Math.round(W * img.naturalHeight / img.naturalWidth);
  visualEl.innerHTML = `<div class="pack-wrap"><img src="${src}" alt="Packaging design" style="width:100%;max-width:520px"><canvas class="overlay" width="${n}" height="${n}"></canvas></div>
    <div class="row" style="margin-top:10px"><label class="note"><input type="checkbox" id="pk-toggle" checked> Show predicted attention</label></div>
    <p class="note">Warmer areas are where low-level contrast and colour are predicted to pull the eye in the first fraction of a second. Numbered boxes are the three strongest hotspots. This model does not read words or recognise products, so check it against what consumers said caught their eye (right).</p>`;
  const cv = visualEl.querySelector('canvas'), cx = cv.getContext('2d'), id = cx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = s[i]; id.data[i * 4] = 255; id.data[i * 4 + 1] = Math.round(255 - 150 * v); id.data[i * 4 + 2] = Math.round(255 - 255 * v); id.data[i * 4 + 3] = 255; }
  cx.putImageData(id, 0, 0);
  visualEl.querySelector('#pk-toggle').onchange = e => (cv.style.display = e.target.checked ? '' : 'none');
  // hotspots: greedy peaks with suppression, mass in 9x9 window
  const tot = s.reduce((a, b) => a + b, 0), taken = new Uint8Array(n * n), spots = [];
  for (let k = 0; k < 3; k++) {
    let best = -1;
    for (let i = 0; i < n * n; i++) if (!taken[i] && (best < 0 || s[i] > s[best])) best = i;
    const bx = best % n, by = Math.floor(best / n);
    let mass = 0;
    for (let y = Math.max(0, by - 6); y < Math.min(n, by + 7); y++) for (let x = Math.max(0, bx - 6); x < Math.min(n, bx + 7); x++) { if (!taken[y * n + x]) mass += s[y * n + x]; taken[y * n + x] = 1; }
    spots.push({ x: bx / n, y: by / n, mass: mass / tot });
  }
  const wrap = visualEl.querySelector('.pack-wrap');
  wrap.style.position = 'relative';
  spots.forEach((p, i) => wrap.insertAdjacentHTML('beforeend', `<span style="position:absolute;left:${(p.x - 0.1) * 100}%;top:${(p.y - 0.1) * 100}%;width:20%;height:20%;border:2px solid #171717;border-radius:10px;display:grid;place-items:start;font:700 12px var(--sans)"><b style="background:#171717;color:#fff;padding:1px 6px;border-radius:8px;margin:-10px 0 0 -10px">${i + 1}</b></span>`));
  // concentration: share of saliency in the top 10% of pixels
  const sorted = [...s].sort((a, b) => b - a), top = sorted.slice(0, Math.round(n * n * 0.1)).reduce((a, b) => a + b, 0) / tot;
  // clutter + colours + contrast at 256px
  const M = 256, h2 = Math.round(M * img.naturalHeight / img.naturalWidth) || M, d = pixels(img, M, h2);
  let edges = 0;
  for (let y = 1; y < h2 - 1; y++) for (let x = 1; x < M - 1; x++) {
    const L = (xx, yy) => lum(d, (yy * M + xx) * 4);
    const gx = L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1);
    const gy = L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1);
    if (Math.hypot(gx, gy) > 0.35) edges++;
  }
  const edgeDensity = edges / ((M - 2) * (h2 - 2));
  const bins = new Map();
  for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5); bins.set(k, (bins.get(k) || 0) + 1); }
  const px = d.length / 4, colours = [...bins.values()].filter(c => c / px > 0.01).length;
  const bgKey = [...bins.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const bg = [((bgKey >> 6) & 7) * 32 + 16, ((bgKey >> 3) & 7) * 32 + 16, (bgKey & 7) * 32 + 16], bgLab = lab(...bg);
  // ΔE of salient pixels vs dominant colour
  let de = 0, cnt = 0;
  for (let y = 0; y < h2; y++) for (let x = 0; x < M; x++) {
    const sv = s[Math.min(n - 1, Math.floor(y / h2 * n)) * n + Math.min(n - 1, Math.floor(x / M * n))];
    if (sv > 0.5) { const i = (y * M + x) * 4, l = lab(d[i], d[i + 1], d[i + 2]); de += Math.hypot(l[0] - bgLab[0], l[1] - bgLab[1], l[2] - bgLab[2]); cnt++; }
  }
  const contrast = cnt ? de / cnt : 0;
  // shelf distance: detail retained after downscaling to 12% then upscaling
  const small = Math.max(8, Math.round(M * 0.12)), c1 = document.createElement('canvas'); c1.width = small; c1.height = Math.max(8, Math.round(h2 * 0.12));
  c1.getContext('2d').drawImage(img, 0, 0, c1.width, c1.height);
  const c2 = document.createElement('canvas'); c2.width = M; c2.height = h2; const x2 = c2.getContext('2d'); x2.imageSmoothingEnabled = true; x2.drawImage(c1, 0, 0, M, h2);
  const d2 = x2.getImageData(0, 0, M, h2).data;
  let e1 = 0, e2 = 0;
  for (let y = 1; y < h2 - 1; y++) for (let x = 1; x < M - 1; x++) {
    const i = (y * M + x) * 4;
    e1 += Math.abs(lum(d, i) - lum(d, i + 4)) + Math.abs(lum(d, i) - lum(d, i + M * 4));
    e2 += Math.abs(lum(d2, i) - lum(d2, i + 4)) + Math.abs(lum(d2, i) - lum(d2, i + M * 4));
  }
  const retained = e1 ? e2 / e1 : 0;
  const verdict = (v, lo, hi, a, b, c) => (v < lo ? a : v < hi ? b : c);
  const row = (name, how, value, word) => `<tr><td>${name}<br><span class="note">${how}</span></td><td class="num" style="white-space:nowrap;min-width:110px"><b>${value}</b>${word ? `<br><span class="note">${word}</span>` : ''}</td></tr>`;
  metricsEl.innerHTML = `<h3 class="st-h3">What the design itself does</h3>
    <p class="note" style="margin-top:4px">Measured from the uploaded image alone, with no AI and no consumers.</p>
    <table class="tbl" style="margin-top:10px">
    ${row('Clear focal point', 'Share of predicted attention that lands on the busiest tenth of the design. Higher means one clear place to look.', Math.round(top * 100) + '%', verdict(top, 0.25, 0.4, 'spread out', 'some focus', 'one clear focus'))}
    ${row('Where the eye lands first', 'Numbered on the map. Share of attention each one draws.', spots.map((p, i) => `${i + 1}: ${Math.round(p.mass * 100)}%`).join('<br>'), '')}
    ${row('Visual clutter', 'Share of the design taken up by sharp edges and fine detail.', (edgeDensity * 100).toFixed(0) + '%', verdict(edgeDensity, 0.06, 0.13, 'clean', 'moderate', 'busy'))}
    ${row('Number of main colours', 'Colours that each cover at least 1% of the design.', colours, '')}
    ${row('Stand-out from the background', 'Colour difference between the areas the eye goes to and the main background colour. Above 40 stands out clearly; below 20 blends in.', contrast.toFixed(0), verdict(contrast, 20, 40, 'blends in', 'stands out a little', 'stands out clearly'))}
    ${row('Shelf visibility from a distance', 'We shrink the image to about an eighth of its size, roughly how it looks from 2 to 3 metres, enlarge it again and measure how much of the fine detail survives.', Math.round(retained * 100) + '%', verdict(retained, 0.25, 0.45, 'small text will be lost', 'larger text survives', 'holds up well'))}</table>
    <p class="note" style="margin-top:10px">Check whether the numbered spots sit on your priority claims: ${claims.map(c => '“' + esc(c) + '”').join(', ')}. If the eye lands on decoration first, the claims compete for the short glance most shoppers give.</p>
    <p class="note" style="margin-top:6px">Busyness is edge density, a simple stand-in for visual clutter (Rosenholtz et al., 2007). Stand-out is colour difference (ΔE) in the CIELAB colour space.</p>`;
}
