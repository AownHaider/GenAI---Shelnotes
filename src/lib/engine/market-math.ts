// Pure market maths (no data imports), shared by the app and the n8n Code nodes.
import type { Agent, MarketPack } from "./markets";

// ---------------------------------------------------------------------------
// Classifier: answers -> indices -> z -> PCA -> GMM posterior
// ---------------------------------------------------------------------------
function item01(m: MarketPack, code: string, v: number | null | undefined, answers: Record<string, number | null | undefined>): number | null {
  if (code === "Y002") {
    let y = v;
    if (y == null) {
      const a = answers.Q154, b = answers.Q155;
      if (a == null || b == null) return null;
      const post = (x: number) => x === 2 || x === 4;
      y = post(a) && post(b) ? 3 : !post(a) && !post(b) ? 1 : 2;
    }
    return y >= 1 && y <= 3 ? (y - 1) / 2 : null;
  }
  const spec = m.items[code];
  if (!spec || v == null || v < 0) return null;
  if (code === "Q111" && v > 2) return null;
  const [lo, hi] = spec.scale;
  if (v < lo || v > hi) return null;
  const x = (v - lo) / (hi - lo);
  return spec.reverse ? 1 - x : x;
}

export function computeIndices(m: MarketPack, answers: Record<string, number | null | undefined>) {
  const out: Record<string, number | null> = {};
  for (const [name, spec] of Object.entries(m.indices)) {
    const vals: number[] = [];
    for (const c of spec.items) {
      let x = item01(m, c, answers[c], answers);
      if (x === null) continue;
      if (spec.flip.includes(c)) x = 1 - x;
      vals.push(x);
    }
    out[name] = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  }
  return out;
}

function zVector(m: MarketPack, indices: Record<string, number | null>) {
  return m.features.map(f => {
    const st = m.standardisation[f];
    const v = indices[f] ?? st.mean;
    return (v - st.mean) / st.sd;
  });
}

function project(m: MarketPack, z: number[]) {
  const c = z.map((v, i) => v - m.pca.mean[i]);
  return m.pca.components.map(comp => comp.reduce((s, w, i) => s + w * c[i], 0));
}

export function pcaPoint(m: MarketPack, a: Agent) {
  const p = project(m, zVector(m, a.indices));
  return { x: Math.round(p[0] * 100) / 100, y: Math.round(p[1] * 100) / 100 };
}

function choleskyLogDetInv(S: number[][]) {
  const n = S.length;
  const L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = S[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j];
    }
  }
  const logdet = 2 * L.reduce((s, r, i) => s + Math.log(r[i]), 0);
  return { L, logdet };
}

function mahalanobis(L: number[][], d: number[]) {
  // solve L y = d
  const y: number[] = [];
  for (let i = 0; i < d.length; i++) {
    let s = d[i];
    for (let k = 0; k < i; k++) s -= L[i][k] * y[k];
    y.push(s / L[i][i]);
  }
  return y.reduce((s, v) => s + v * v, 0);
}

export function classifyPack(m: MarketPack, answers: Record<string, number | null | undefined>) {
  const indices = computeIndices(m, answers);
  const missing = m.features.filter(f => indices[f] === null);
  const p = project(m, zVector(m, indices));
  const { weights, means, covariances } = m.segmentation.gmm;
  const logs = weights.map((w, k) => {
    const { L, logdet } = choleskyLogDetInv(covariances[k]);
    const d = p.map((v, i) => v - means[k][i]);
    return Math.log(w) - 0.5 * (logdet + mahalanobis(L, d) + p.length * Math.log(2 * Math.PI));
  });
  const mx = Math.max(...logs);
  const ex = logs.map(l => Math.exp(l - mx));
  const tot = ex.reduce((s, v) => s + v, 0);
  const posterior = ex.map(v => v / tot);
  const segment = posterior.indexOf(Math.max(...posterior));
  return { segment, posterior, indices, missing_features: missing, point: { x: p[0], y: p[1] } };
}
