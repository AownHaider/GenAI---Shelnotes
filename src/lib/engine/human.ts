// Real shoppers: public test link -> WVS screener (same items the segments are
// built on) -> timed exposure -> same open questions as agents. Each human is
// classified into a segment (GMM posterior), paired with the nearest synthetic
// twin, and per-segment twin-vs-human gaps are calibrated with EB shrinkage.
import { randomUUID } from "node:crypto";
import { locale } from "./locale";
import { classify, getAgents, getMarket, computeIndices, type MarketCode } from "./markets";
import { CONSTRUCTS, scoreTexts, type Construct } from "./ssr";
import { cosine, embed, emptyUsage, type Usage } from "./llm";
import { COL, StudyError, type StudyDoc } from "./service";
import { mean, shrinkCalibrate, jsd } from "./stats";
import { store } from "./store";

// Screener: items feeding the segmentation features, in a sensible order.
export const SCREENER_ITEMS = ["Q46", "Q47", "Q49", "Q48", "Q50", "Q286", "Q287", "Q288", "Q142", "Q143", "Q57", "Q66", "Q67", "Q77",
  "Q6", "Q164", "Q171", "Q158", "Q159", "Q163", "Q206", "Q207", "Q2", "Q3"];

export async function publicStudyInfo(id: string) {
  const db = await store();
  const doc = await db.get<StudyDoc>(COL, id);
  if (!doc || doc.status !== "complete") throw new StudyError("This test link is not active.", 404);
  const m = getMarket(doc.config.market);
  const humans = await db.list<{ design_id: string }>(`${COL}/${id}/humans`, undefined, 1000);
  // assign the design with the fewest human responses (balanced monadic)
  const counts = doc.config.designs.map(d => humans.filter(h => h.design_id === d.id).length);
  const design = doc.config.designs[counts.indexOf(Math.min(...counts))];
  const img = await db.get<{ image: string }>(`${COL}/${id}/designs`, design.id);
  return {
    id, market: doc.config.market, product_name: doc.config.product_name, price: doc.config.price, currency: doc.config.currency,
    claims: doc.config.claims, design: { id: design.id, image: img?.image ?? null },
    regions: [...new Set(getAgents(doc.config.market).map(a => a.region).filter(Boolean))].sort(),
    region_label: locale(doc.config.market).region_label, education_labels: locale(doc.config.market).edu_short,
    screener: SCREENER_ITEMS.map(code => ({ code, ...m.items[code] })),
    constructs: { purchase_intent: CONSTRUCTS.purchase_intent.question, appeal: CONSTRUCTS.appeal.question },
  };
}

const t = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function submitHuman(id: string, body: Record<string, unknown>) {
  const db = await store();
  const doc = await db.get<StudyDoc>(COL, id);
  if (!doc || doc.status !== "complete") throw new StudyError("This test link is not active.", 404);
  const existing = await db.list(`${COL}/${id}/humans`, undefined, 1000);
  if (existing.length >= 300) throw new StudyError("This study has reached its response limit.", 429);
  const m = getMarket(doc.config.market);
  const answersIn = (body.screener && typeof body.screener === "object" ? body.screener : {}) as Record<string, unknown>;
  const answers: Record<string, number | null> = {};
  for (const code of SCREENER_ITEMS) {
    const v = Number(answersIn[code]);
    const [lo, hi] = m.items[code].scale;
    answers[code] = Number.isInteger(v) && v >= lo && v <= hi ? v : null;
  }
  const answered = Object.values(answers).filter(v => v !== null).length;
  if (answered < SCREENER_ITEMS.length * 0.7) throw new StudyError("Please answer the background questions.");
  const design_id = typeof body.design_id === "string" && doc.config.designs.some(d => d.id === body.design_id) ? body.design_id : doc.config.designs[0].id;
  const demo = (body.demographics && typeof body.demographics === "object" ? body.demographics : {}) as Record<string, unknown>;
  const unaided = (body.unaided && typeof body.unaided === "object" ? body.unaided : {}) as Record<string, unknown>;
  const claimsIn = Array.isArray(body.claims) ? body.claims as Record<string, unknown>[] : [];
  const stated = (body.stated && typeof body.stated === "object" ? body.stated : {}) as Record<string, unknown>;
  const cls = classify(doc.config.market, answers);
  const usage: Usage = emptyUsage();
  const texts: Record<string, string> = {
    purchase_intent: t(unaided.purchase_text), appeal: t(unaided.appeal_text), clarity: t(unaided.clarity_text),
    uniqueness: t(unaided.uniqueness_text), value: t(unaided.value_text),
  };
  const ssr: Record<string, { mean: number; top2: number }> = {};
  for (const [k, v] of Object.entries(texts)) if (v) { const [s] = await scoreTexts(k as Construct, [v], usage); ssr[k] = { mean: s.mean, top2: s.top2 }; }
  const beliefTexts = doc.config.claims.map(c => t(claimsIn.find(x => x.claim_id === c.id)?.belief_text));
  if (beliefTexts.some(Boolean)) {
    const b = await scoreTexts("believability", beliefTexts.map(x => x || "Not sure."), usage);
    ssr.believability = { mean: mean(b.map(x => x.mean)), top2: mean(b.map(x => x.top2)) };
  }
  const main = t(unaided.main_message);
  const [mv, iv] = await embed([main || "nothing", doc.config.intended_message], usage);
  // nearest synthetic twin in the same segment (index space)
  const z = (ix: Record<string, number | null>) => m.features.map(f => ((ix[f] ?? m.standardisation[f].mean) - m.standardisation[f].mean) / m.standardisation[f].sd);
  const hz = z(cls.indices);
  const twin = doc.plan.map(p => getAgents(doc.config.market).find(a => a.id === p.agent_id)!)
    .filter(a => a && a.segment === cls.segment && doc.plan.find(p => p.agent_id === a.id)?.design_id === design_id)
    .map(a => ({ a, d: Math.hypot(...z(a.indices).map((v, i) => v - hz[i])) })).sort((x, y) => x.d - y.d)[0]?.a;
  const rec = {
    id: randomUUID(), created_at: new Date().toISOString(), design_id,
    demographics: { age: Number(demo.age) || null, sex: t(demo.sex, 10) || null, region: t(demo.region, 60) || null, urban: t(demo.urban, 10) || null, education: t(demo.education, 10) || null },
    answers, indices: cls.indices, segment: cls.segment, posterior: cls.posterior.map(p => Math.round(p * 1000) / 1000),
    unaided: { first_noticed: t(unaided.first_noticed), recall: t(unaided.recall), main_message: main, ...texts, likes: t(unaided.likes), dislikes: t(unaided.dislikes) },
    claims: doc.config.claims.map(c => { const x = claimsIn.find(y => y.claim_id === c.id) ?? {}; return { claim_id: c.id, noticed: ["yes", "no", "unsure"].includes(String(x.noticed)) ? x.noticed : "unsure", understood_as: t(x.understood_as), belief_text: t(x.belief_text) }; }),
    stated: { purchase_intent: clamp5(stated.purchase_intent), appeal: clamp5(stated.appeal) },
    ssr, message_match: Math.round(cosine(mv, iv) * 1000) / 1000,
    twin_id: twin?.id ?? null, exposure_ms: Number(body.exposure_ms) || null,
  };
  await db.set(`${COL}/${id}/humans`, rec.id, rec);
  const seg = m.segments[cls.segment];
  return { thanks: true, segment: { name: seg.name, summary: seg.summary, probability: Math.round(cls.posterior[cls.segment] * 100) } };
}

function clamp5(v: unknown) { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; }

type HumanRec = Awaited<ReturnType<typeof readHumans>>[number];
async function readHumans(id: string) {
  const db = await store();
  return db.list<{ design_id: string; segment: number; posterior: number[]; ssr: Record<string, { mean: number; top2: number }>; message_match: number; stated: { purchase_intent: number | null; appeal: number | null }; twin_id: string | null; unaided: Record<string, string>; demographics: Record<string, unknown>; created_at: string }>(`${COL}/${id}/humans`, undefined, 1000);
}

/** Founder view: coverage, twin-vs-human by segment, calibration, SSR validity. */
export async function humanComparison(doc: StudyDoc) {
  const db = await store();
  const humans: HumanRec[] = await readHumans(doc.id);
  const m = getMarket(doc.config.market as MarketCode);
  const res = await db.get<{ scored: { a: string; d: string; s: number; mm: number; k: Record<string, [number, number]> }[] }>(`${COL}/${doc.id}/results`, "latest");
  const scored = res?.scored ?? [];
  const metrics = ["purchase_intent", "appeal", "clarity", "value", "believability"] as const;
  const segs = m.segments.map((s, i) => ({ i, name: s.name ?? s.id, share: s.share }));
  const coverage = segs.map(s => ({ segment: s.i, name: s.name, market_share: s.share, humans: humans.filter(h => h.segment === s.i).length }));
  const calibration = Object.fromEntries(metrics.map(k => {
    const rows = segs.map(s => ({
      agent: mean(scored.filter(r => r.s === s.i && r.k[k]).map(r => r.k[k][0])),
      humans: humans.filter(h => h.segment === s.i && h.ssr[k]).map(h => h.ssr[k].mean),
    }));
    const cal = shrinkCalibrate(rows.map(r => ({ agent: Number.isFinite(r.agent) ? r.agent : 3, humans: r.humans })));
    return [k, segs.map((s, j) => ({ segment: s.i, name: s.name, ...cal[j] }))];
  }));
  // market-level calibrated estimate = share-weighted calibrated segment means
  const calibrated_market = Object.fromEntries(metrics.map(k => [k, Math.round(segs.reduce((acc, s, j) => acc + s.share * (calibration[k][j].calibrated ?? 3), 0) * 100) / 100]));
  const raw_market = Object.fromEntries(metrics.map(k => [k, Math.round(mean(scored.filter(r => r.k[k]).map(r => r.k[k][0])) * 100) / 100]));
  // distribution fidelity on purchase intent (rounded SSR means into 1..5 bins)
  const bins = (xs: number[]) => [1, 2, 3, 4, 5].map(b => xs.filter(x => Math.round(x) === b).length);
  const humanPI = humans.filter(h => h.ssr.purchase_intent).map(h => h.ssr.purchase_intent.mean);
  const agentPI = scored.map(r => r.k.purchase_intent?.[0]).filter((x): x is number => x != null);
  // SSR validity on humans: correlation of text-derived SSR with stated 1-5 rating
  const pairs = humans.filter(h => h.stated.purchase_intent && h.ssr.purchase_intent).map(h => [h.ssr.purchase_intent.mean, h.stated.purchase_intent!] as const);
  const corr = pairs.length > 3 ? pearson(pairs.map(p => p[0]), pairs.map(p => p[1])) : null;
  const twins = humans.slice(-12).reverse().map(h => {
    const tw = scored.find(r => r.a === h.twin_id);
    return { human: { segment: segs[h.segment]?.name, main_message: h.unaided.main_message, purchase_text: h.unaided.purchase_intent, pi: h.ssr.purchase_intent?.mean ?? null, stated_pi: h.stated.purchase_intent },
      twin: tw ? { agent_id: tw.a, pi: tw.k.purchase_intent?.[0] ?? null } : null };
  });
  return {
    n: humans.length, coverage,
    warnings: coverage.filter(c => c.humans < 3).map(c => `${c.humans === 0 ? "No real shoppers yet" : `Only ${c.humans} real shopper${c.humans === 1 ? "" : "s"}`} in "${c.name}" (${Math.round(c.market_share * 100)}% of the market): its calibration leans on the pooled gap.`),
    calibration, calibrated_market, raw_market,
    fidelity: { purchase_intent_jsd: humanPI.length >= 5 ? jsd(bins(humanPI), bins(agentPI)) : null, human_n: humanPI.length },
    ssr_validity: { pearson_r: corr, n: pairs.length },
    twins,
  };
}

function pearson(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b);
  let s = 0, sa = 0, sb = 0;
  a.forEach((x, i) => { s += (x - ma) * (b[i] - mb); sa += (x - ma) ** 2; sb += (b[i] - mb) ** 2; });
  return sa && sb ? Math.round((s / Math.sqrt(sa * sb)) * 1000) / 1000 : null;
}

export { computeIndices };
