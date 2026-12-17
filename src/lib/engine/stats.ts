// Statistics used in results: bootstrap CIs, permutation tests, OLS drivers with
// Pratt relative importance, and empirical-Bayes shrinkage for human calibration.
import { Rng } from "./rng";

export const mean = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : NaN);
export const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, xs.length - 1));
};
const round = (v: number, d = 3) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

export interface Est { value: number | null; lo: number | null; hi: number | null; n: number }

/** Percentile bootstrap CI of the mean (seeded, 1000 resamples). */
export function bootMean(xs: number[], seed = 1, reps = 1000): Est {
  const n = xs.length;
  if (!n) return { value: null, lo: null, hi: null, n: 0 };
  const rng = new Rng(seed);
  const bs: number[] = [];
  for (let r = 0; r < reps; r++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += xs[rng.int(n)];
    bs.push(s / n);
  }
  bs.sort((a, b) => a - b);
  return { value: round(mean(xs)), lo: round(bs[Math.floor(0.025 * reps)]), hi: round(bs[Math.ceil(0.975 * reps) - 1]), n };
}

/** Two-sided permutation test on the difference of means. */
export function permutationTest(a: number[], b: number[], seed = 7, reps = 2000) {
  if (!a.length || !b.length) return { diff: null, p: null };
  const obs = mean(a) - mean(b);
  const all = [...a, ...b];
  const rng = new Rng(seed);
  let extreme = 0;
  for (let r = 0; r < reps; r++) {
    rng.shuffle(all);
    const d = mean(all.slice(0, a.length)) - mean(all.slice(a.length));
    if (Math.abs(d) >= Math.abs(obs) - 1e-12) extreme++;
  }
  return { diff: round(obs), p: round((extreme + 1) / (reps + 1), 4) };
}

/** Wilson interval for a proportion. */
export function wilson(k: number, n: number): Est {
  if (!n) return { value: null, lo: null, hi: null, n: 0 };
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return { value: round(p), lo: round(Math.max(0, c - h)), hi: round(Math.min(1, c + h)), n };
}

// --- linear algebra for small OLS ---
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

function standardize(xs: number[]) {
  const m = mean(xs), s = sd(xs) || 1;
  return xs.map(v => (v - m) / s);
}

function olsStd(X: number[][], y: number[]) {
  const k = X[0].length;
  const Z = X[0].map((_, j) => standardize(X.map(r => r[j])));
  const yz = standardize(y);
  const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => Z[i].reduce((s, v, t) => s + v * Z[j][t], 0)));
  const Xty = Array.from({ length: k }, (_, i) => Z[i].reduce((s, v, t) => s + v * yz[t], 0));
  const beta = solve(XtX.map((r, i) => r.map((v, j) => v + (i === j ? 1e-6 : 0))), Xty);
  if (!beta) return null;
  const r = Z.map(z => z.reduce((s, v, t) => s + v * yz[t], 0) / (y.length - 1));
  const r2 = beta.reduce((s, b, j) => s + b * r[j], 0);
  return { beta, r, r2 };
}

/**
 * Key-driver analysis: standardised OLS of the outcome on drivers, with Pratt's
 * measure (beta x r / R^2) as relative importance and bootstrap CIs on betas.
 */
export function drivers(names: string[], X: number[][], y: number[], seed = 3, reps = 300) {
  if (y.length < names.length + 5) return null;
  const fit = olsStd(X, y);
  if (!fit) return null;
  const rng = new Rng(seed);
  const boots: number[][] = names.map(() => []);
  for (let r = 0; r < reps; r++) {
    const idx = Array.from({ length: y.length }, () => rng.int(y.length));
    const f = olsStd(idx.map(i => X[i]), idx.map(i => y[i]));
    if (f) f.beta.forEach((b, j) => boots[j].push(b));
  }
  return {
    r2: round(fit.r2),
    n: y.length,
    drivers: names.map((name, j) => {
      const b = boots[j].sort((a, c) => a - c);
      return {
        name, beta: round(fit.beta[j]), r: round(fit.r[j]),
        importance: round(Math.max(0, (fit.beta[j] * fit.r[j]) / (fit.r2 || 1))),
        lo: round(b[Math.floor(0.025 * b.length)] ?? NaN), hi: round(b[Math.ceil(0.975 * b.length) - 1] ?? NaN),
      };
    }).sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0)),
  };
}

/**
 * Empirical-Bayes calibration of agent estimates with human data, per segment.
 * For segment s: agent mean a_s, human mean h_s (n_s humans, within-sd sigma).
 * Gap d_s = h_s - a_s; prior d_s ~ N(mu, tau^2) estimated across segments
 * (method of moments). Posterior gap shrinks small samples toward the pooled gap.
 */
export function shrinkCalibrate(segs: { agent: number; humans: number[] }[]) {
  const withH = segs.filter(s => s.humans.length > 0);
  const allH = withH.flatMap(s => s.humans);
  const sigma2 = allH.length > 1 ? sd(allH) ** 2 : 1;
  const gaps = withH.map(s => mean(s.humans) - s.agent);
  const mu = gaps.length ? mean(gaps) : 0;
  const se2 = withH.map(s => sigma2 / s.humans.length);
  const tau2 = gaps.length > 1 ? Math.max(0, mean(gaps.map(g => (g - mu) ** 2)) - mean(se2)) : 0;
  return segs.map(s => {
    const n = s.humans.length;
    if (!n) return { agent: round(s.agent), human: null, n: 0, weight: 0, gap: round(mu), calibrated: round(s.agent + mu), lo: null, hi: null };
    const se = sigma2 / n;
    const w = tau2 + se > 0 ? tau2 / (tau2 + se) : 0; // weight on the segment's own gap
    const g = w * (mean(s.humans) - s.agent) + (1 - w) * mu;
    const postVar = 1 / (1 / Math.max(tau2, 1e-9) + 1 / se);
    const half = 1.96 * Math.sqrt(Math.min(postVar + sigma2 / Math.max(allH.length, 1), 4));
    return { agent: round(s.agent), human: round(mean(s.humans)), n, weight: round(w), gap: round(g),
      calibrated: round(s.agent + g), lo: round(s.agent + g - half), hi: round(s.agent + g + half) };
  });
}

/** Jensen-Shannon divergence (base 2) between two distributions. */
export function jsd(p: number[], q: number[]) {
  const norm = (v: number[]) => { const t = v.reduce((a, b) => a + b, 0) || 1; return v.map(x => x / t); };
  const P = norm(p), Q = norm(q), M = P.map((v, i) => (v + Q[i]) / 2);
  const kl = (a: number[], b: number[]) => a.reduce((s, v, i) => (v > 0 ? s + v * Math.log2(v / b[i]) : s), 0);
  return round(0.5 * kl(P, M) + 0.5 * kl(Q, M), 4);
}

const dist2 = (a: number[], b: number[]) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);

/** k-means++ with restarts (seeded). Returns labels, centres and within-cluster SS. */
export function kmeans(X: number[][], k: number, seed = 11, restarts = 8, iters = 60) {
  const rng = new Rng(seed);
  let best: { labels: number[]; centres: number[][]; wss: number } | null = null;
  for (let r = 0; r < restarts; r++) {
    const centres = [X[rng.int(X.length)].slice()];
    while (centres.length < k) {
      const d = X.map(x => Math.min(...centres.map(c => dist2(x, c))));
      let u = rng.next() * d.reduce((a, b) => a + b, 0), i = 0;
      while (i < d.length - 1 && (u -= d[i]) > 0) i++;
      centres.push(X[i].slice());
    }
    let labels = new Array(X.length).fill(0);
    for (let it = 0; it < iters; it++) {
      const next = X.map(x => centres.reduce((b, c, j) => (dist2(x, c) < dist2(x, centres[b]) ? j : b), 0));
      const moved = next.some((l, i) => l !== labels[i]);
      labels = next;
      for (let j = 0; j < k; j++) {
        const m = X.filter((_, i) => labels[i] === j);
        if (m.length) centres[j] = m[0].map((_, d) => mean(m.map(x => x[d])));
      }
      if (!moved && it > 0) break;
    }
    const wss = X.reduce((s, x, i) => s + dist2(x, centres[labels[i]]), 0);
    if (!best || wss < best.wss) best = { labels, centres: centres.map(c => c.slice()), wss };
  }
  return best!;
}

/** Mean silhouette width (Euclidean). */
/** Adjusted Rand index: agreement between two groupings of the same items, 1 = identical, about 0 = chance. */
export function adjustedRand(a: number[], b: number[]) {
  const n = a.length, c2 = (x: number) => (x * (x - 1)) / 2;
  const tab = new Map<string, number>(), ra = new Map<number, number>(), rb = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    tab.set(a[i] + "|" + b[i], (tab.get(a[i] + "|" + b[i]) ?? 0) + 1);
    ra.set(a[i], (ra.get(a[i]) ?? 0) + 1); rb.set(b[i], (rb.get(b[i]) ?? 0) + 1);
  }
  let sij = 0, sa = 0, sb = 0;
  tab.forEach(v => (sij += c2(v))); ra.forEach(v => (sa += c2(v))); rb.forEach(v => (sb += c2(v)));
  const expected = (sa * sb) / c2(n), max = (sa + sb) / 2;
  return max === expected ? 1 : (sij - expected) / (max - expected);
}

/** Bootstrap stability of a k-means solution: refit on resamples, assign everyone to the refitted
 *  centres, and compare with the full-data grouping (mean adjusted Rand index). */
export function kmeansStability(X: number[][], k: number, labels: number[], seed = 5, reps = 10) {
  const rng = new Rng(seed);
  let tot = 0;
  for (let r = 0; r < reps; r++) {
    const idx = Array.from({ length: X.length }, () => rng.int(X.length));
    const km = kmeans(idx.map(i => X[i]), k, seed + 100 + r, 4, 40);
    const re = X.map(x => km.centres.reduce((b, c, j) => (dist2(x, c) < dist2(x, km.centres[b]) ? j : b), 0));
    tot += adjustedRand(labels, re);
  }
  return tot / reps;
}

export function silhouette(X: number[][], labels: number[]) {
  const k = Math.max(...labels) + 1;
  const s = X.map((x, i) => {
    const byC = Array.from({ length: k }, () => [] as number[]);
    X.forEach((y, j) => { if (j !== i) byC[labels[j]].push(Math.sqrt(dist2(x, y))); });
    const a = byC[labels[i]].length ? mean(byC[labels[i]]) : 0;
    const b = Math.min(...byC.map((d, c) => (c === labels[i] || !d.length ? Infinity : mean(d))));
    return Number.isFinite(b) && Math.max(a, b) > 0 ? (b - a) / Math.max(a, b) : 0;
  });
  return mean(s);
}
