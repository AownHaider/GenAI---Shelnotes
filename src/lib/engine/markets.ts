// Market packs: built offline by scripts/market_pipeline/build_market_pack.py.
// Holds aggregates, the segment classifier and synthetic agents (no WVS microdata).
import pakMeta from "@/data/markets/pak.json";
import pakAgents from "@/data/markets/pak.agents.json";
import usaMeta from "@/data/markets/usa.json";
import usaAgents from "@/data/markets/usa.agents.json";
import indMeta from "@/data/markets/ind.json";
import indAgents from "@/data/markets/ind.agents.json";
import bgdMeta from "@/data/markets/bgd.json";
import bgdAgents from "@/data/markets/bgd.agents.json";
import idnMeta from "@/data/markets/idn.json";
import idnAgents from "@/data/markets/idn.agents.json";
import egyMeta from "@/data/markets/egy.json";
import egyAgents from "@/data/markets/egy.agents.json";
import turMeta from "@/data/markets/tur.json";
import turAgents from "@/data/markets/tur.agents.json";
import mysMeta from "@/data/markets/mys.json";
import mysAgents from "@/data/markets/mys.agents.json";
import gbrMeta from "@/data/markets/gbr.json";
import gbrAgents from "@/data/markets/gbr.agents.json";
import { Rng } from "./rng";
import { classifyPack, pcaPoint } from "./market-math";

export type MarketCode = string;

export interface ItemSpec { text: string; options: string[] | null; scale: [number, number]; reverse: boolean; nominal?: boolean }
export interface IndexSpec { label: string; items: string[]; note: string; alpha: number | null; flip: string[] }
export interface SegmentProfile {
  id: string; name?: string; summary?: string; share: number; n_respondents: number; descriptor: string;
  index_z: Record<string, number>; index_mean: Record<string, number>; traits: Record<string, number>;
  demographics: Record<string, Record<string, number>>; mean_posterior: number;
}
export interface MarketPack {
  market: MarketCode; name: string; currency: string; built: string;
  source: { survey: string; fieldwork_n: number; used_n: number; census: string };
  calibration: { method: string; iterations: number; design_effect: number; effective_n: number;
    margins: Record<string, Record<string, { target: number; sample: number; weighted: number }>> };
  items: Record<string, ItemSpec>;
  indices: Record<string, IndexSpec>;
  features: string[];
  traits: string[];
  standardisation: Record<string, { mean: number; sd: number }>;
  pca: { mean: number[]; components: number[][]; eigenvalues: number[]; explained: number[]; loadings: Record<string, number[]> };
  segmentation: { method: string; k: number; silhouette: number; stability_ari: number;
    trials: { k: number; bic: number; min_share: number; silhouette: number; stability_ari: number }[];
    gmm: { weights: number[]; means: number[][]; covariances: number[][][] } };
  segments: SegmentProfile[];
}
export interface Agent {
  id: string; segment: number; segment_posterior: number[];
  age: number; age_band: string; sex: "male" | "female"; urban: "urban" | "rural" | null; region: string | null;
  education: "lower" | "middle" | "higher" | null; income: "low" | "middle" | "high" | null;
  employment: string | null; married: string | null; household_size: number | null;
  indices: Record<string, number | null>;
  answers: Record<string, number | null>;
}

const PACKS: Record<MarketCode, { meta: MarketPack; agents: Agent[] }> = {
  PAK: { meta: pakMeta as unknown as MarketPack, agents: pakAgents as unknown as Agent[] },
  USA: { meta: usaMeta as unknown as MarketPack, agents: usaAgents as unknown as Agent[] },
  IND: { meta: indMeta as unknown as MarketPack, agents: indAgents as unknown as Agent[] },
  BGD: { meta: bgdMeta as unknown as MarketPack, agents: bgdAgents as unknown as Agent[] },
  IDN: { meta: idnMeta as unknown as MarketPack, agents: idnAgents as unknown as Agent[] },
  EGY: { meta: egyMeta as unknown as MarketPack, agents: egyAgents as unknown as Agent[] },
  TUR: { meta: turMeta as unknown as MarketPack, agents: turAgents as unknown as Agent[] },
  MYS: { meta: mysMeta as unknown as MarketPack, agents: mysAgents as unknown as Agent[] },
  GBR: { meta: gbrMeta as unknown as MarketPack, agents: gbrAgents as unknown as Agent[] },
};

export const MARKET_CODES = Object.keys(PACKS) as MarketCode[];

export function isMarket(code: unknown): code is MarketCode {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(PACKS, code);
}

export function getMarket(code: MarketCode): MarketPack {
  return PACKS[code].meta;
}

export function getAgents(code: MarketCode): Agent[] {
  return PACKS[code].agents;
}

/** Public summary for the wizard and market screens (no agents). */
export function marketSummary(code: MarketCode) {
  const m = getMarket(code);
  const agents = getAgents(code);
  const regions = [...new Set(agents.map(a => a.region).filter(Boolean))].sort() as string[];
  return {
    market: m.market, name: m.name, currency: m.currency, source: m.source, calibration: m.calibration,
    indices: m.indices, features: m.features, traits: m.traits,
    pca: { explained: m.pca.explained, loadings: m.pca.loadings },
    segmentation: { method: m.segmentation.method, k: m.segmentation.k, silhouette: m.segmentation.silhouette,
      stability_ari: m.segmentation.stability_ari, trials: m.segmentation.trials },
    segments: m.segments, regions, population_size: agents.length,
    map: agents.slice(0, 600).map(a => ({ s: a.segment, ...pcaPoint(m, a) })),
  };
}

// ---------------------------------------------------------------------------
// Audience filters and sampling
// ---------------------------------------------------------------------------
export interface AudienceFilter {
  age_bands?: string[]; sexes?: string[]; urban?: string[]; regions?: string[];
  education?: string[]; income?: string[]; segments?: number[];
}

export function matchesFilter(a: Agent, f: AudienceFilter): boolean {
  const ok = <T>(list: T[] | undefined, v: T | null) => !list || list.length === 0 || (v !== null && list.includes(v));
  return ok(f.age_bands, a.age_band) && ok(f.sexes, a.sex) && ok(f.urban, a.urban) && ok(f.regions, a.region) &&
    ok(f.education, a.education) && ok(f.income, a.income) && ok(f.segments, a.segment);
}

export function audienceSize(code: MarketCode, f: AudienceFilter) {
  const all = getAgents(code);
  const hits = all.filter(a => matchesFilter(a, f));
  const bySegment = getMarket(code).segments.map((_, i) => hits.filter(a => a.segment === i).length / Math.max(1, hits.length));
  return { share_of_market: hits.length / all.length, available: hits.length, by_segment: bySegment };
}

/**
 * Draw n agents matching the filter. The synthetic population is already a
 * weight-proportional draw, so simple random sampling within the filter keeps it
 * representative; we stratify by segment so small segments are not lost.
 */
export function sampleAgents(code: MarketCode, n: number, f: AudienceFilter, seed: number): Agent[] {
  const rng = new Rng(seed);
  const pool = getAgents(code).filter(a => matchesFilter(a, f));
  if (pool.length <= n) return rng.shuffle([...pool]);
  const k = getMarket(code).segments.length;
  const groups: Agent[][] = Array.from({ length: k }, () => []);
  for (const a of pool) groups[a.segment].push(a);
  const out: Agent[] = [];
  // proportional allocation with largest-remainder rounding
  const exact = groups.map(g => (g.length / pool.length) * n);
  const base = exact.map(Math.floor);
  let left = n - base.reduce((s, v) => s + v, 0);
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((x, y) => y[0] - x[0]);
  for (const [, i] of order) { if (left <= 0) break; base[i]++; left--; }
  groups.forEach((g, i) => out.push(...rng.shuffle([...g]).slice(0, base[i])));
  return rng.shuffle(out);
}

export { computeIndices, pcaPoint } from "./market-math";

export function classify(code: MarketCode, answers: Record<string, number | null | undefined>) {
  return classifyPack(getMarket(code), answers);
}
