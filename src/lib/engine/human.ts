// Real shoppers: public test link -> WVS screener (same items the segments are
// built on) -> timed exposure -> same open questions as agents. Each human is
// classified into a segment (GMM posterior), paired with the nearest synthetic
// twin, and per-segment twin-vs-human gaps are calibrated with EB shrinkage.
import { randomUUID } from "node:crypto";
import { locale } from "./locale";
import { getAgents, getMarket, computeIndices, type MarketCode } from "./markets";
import { COL, StudyError, getStudy, runCtx, validStudyId, type StudyDoc } from "./service";
import { store } from "./store";
import { PLANS, planId, type UserDoc } from "./plans";
import { CONSTRUCTS } from "./ssr";
import { CATEGORIES } from "./categories";
import { runCompare, runShopper } from "./runner";
import { recordFlag } from "./flags";
import { SCREENER_ITEMS, type CompactScored, type HumanRec } from "./pipeline";

// Screener: items feeding the segmentation features (defined with the pipeline).
export { SCREENER_ITEMS };

export async function publicStudyInfo(id: string) {
  if (!validStudyId(id)) throw new StudyError("This study is no longer available.", 404);
  const db = await store();
  const doc = await db.get<StudyDoc>(COL, id);
  if (!doc) throw new StudyError("This study is no longer available.", 404);
  if (doc.status !== "complete") throw new StudyError("This test link is not active.", 404);
  const m = getMarket(doc.config.market);
  const humans = await db.list<{ design_id: string }>(`${COL}/${id}/humans`, undefined, 1000);
  // assign the design with the fewest human responses (balanced monadic)
  const counts = doc.config.designs.map(d => humans.filter(h => h.design_id === d.id).length);
  const design = doc.config.designs[counts.indexOf(Math.min(...counts))];
  const img = await db.get<{ image: string }>(`${COL}/${id}/designs`, design.id);
  return {
    id, market: doc.config.market, product_name: doc.config.product_name, price: doc.config.price, price_shown: doc.config.price_shown !== false, currency: doc.config.currency,
    claims: doc.config.claims, design: { id: design.id, image: img?.image ?? null },
    regions: [...new Set(getAgents(doc.config.market).map(a => a.region).filter(Boolean))].sort(),
    region_label: locale(doc.config.market).region_label, education_labels: locale(doc.config.market).edu_short,
    screener: SCREENER_ITEMS.map(code => ({ code, ...m.items[code] })),
    benefits: { category: CATEGORIES[doc.config.category as keyof typeof CATEGORIES]?.label ?? doc.config.category, items: CATEGORIES[doc.config.category as keyof typeof CATEGORIES]?.benefits ?? [] },
    constructs: { purchase_intent: CONSTRUCTS.purchase_intent.question, appeal: CONSTRUCTS.appeal.question },
  };
}

const t = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function submitHuman(id: string, body: Record<string, unknown>) {
  if (!validStudyId(id)) throw new StudyError("This study is no longer available.", 404);
  const db = await store();
  const doc = await db.get<StudyDoc>(COL, id);
  if (!doc) throw new StudyError("This study is no longer available.", 404);
  if (doc.status !== "complete") throw new StudyError("This test link is not active.", 404);
  // The study owner's plan sets how many real shoppers one study can take.
  const [existing, owner] = await Promise.all([db.list(`${COL}/${id}/humans`, undefined, 1000, ["created_at"]), db.get<UserDoc>("v2_users", doc.owner_uid)]);
  if (existing.length >= PLANS[planId(owner, doc.owner_email)].human_responses) throw new StudyError("This study is not taking more responses. Thank you for your time.", 429);
  const agents = new Map(getAgents(doc.config.market).map(a => [a.id, a]));
  const ns = (await db.get<{ results: { need_states?: { benefits?: string[]; states: { id: number; name: string; centre?: number[] }[] } | null } }>(`${COL}/${id}/results`, "latest"))?.results.need_states;
  const { record, reply } = await runShopper({
    need_states: ns?.benefits && ns.states.every(s => s.centre) ? { benefits: ns.benefits, states: ns.states.map(s => ({ id: s.id, name: s.name, centre: s.centre! })) } : null,
    market: getMarket(doc.config.market), intended_message: doc.config.intended_message, claims: doc.config.claims,
    design_ids: doc.config.designs.map(d => d.id),
    plan: doc.plan.filter(p => agents.has(p.agent_id)).map(p => ({ agent: agents.get(p.agent_id)!, design_id: p.design_id })),
    body,
  }, runCtx(doc, true));
  const rec = { id: randomUUID(), created_at: new Date().toISOString(), ...record };
  await db.set(`${COL}/${id}/humans`, rec.id, rec);
  if ((record as { quality?: string }).quality === "junk") await recordFlag({ kind: "shopper", verdict: "flagged", reason: "junk", text: String((record as { unaided?: { main_message?: string } }).unaided?.main_message ?? ""), study_id: id });
  return reply;
}


async function readHumans(id: string) {
  const db = await store();
  return db.list<{ design_id: string; segment: number; posterior: number[]; ssr: Record<string, { mean: number; top2: number }>; message_match: number; stated: { purchase_intent: number | null; appeal: number | null }; twin_id: string | null; unaided: Record<string, string>; demographics: Record<string, unknown>; created_at: string }>(`${COL}/${id}/humans`, undefined, 1000);
}

/** Founder view: coverage, twin-vs-human by segment, calibration, SSR validity. */
export async function humanComparison(id: string, uid: string) {
  const db = await store();
  // The comparison only changes when a real shopper arrives or the study is re-analysed, so it is kept and
  // reused. The ownership check and the small reads that tell whether it is still current run together.
  const [doc, stamps, meta, saved] = await Promise.all([
    getStudy(id, uid),
    db.list<{ created_at: string }>(`${COL}/${id}/humans`, undefined, 1000, ["created_at"]),
    db.list<{ generated_at?: string }>(`${COL}/${id}/results`, undefined, 5, ["generated_at"]),
    db.get<{ key: string; json: string }>(`${COL}/${id}/results`, "compare"),
  ]);
  const key = `${stamps.length}|${stamps.map(h => h.created_at).sort().pop() ?? ""}|${meta.find(m => m._id === "latest")?.generated_at ?? ""}`;
  if (saved?.key === key && saved.json) return JSON.parse(saved.json) as Awaited<ReturnType<typeof runCompare>>;
  const out = await computeComparison(doc);
  await db.set(`${COL}/${id}/results`, "compare", { key, json: JSON.stringify(out) }); // a string: Firestore cannot store nested arrays
  return out;
}

async function computeComparison(doc: StudyDoc) {
  const db = await store();
  const humans = await readHumans(doc.id);
  const res = await db.get<{ scored: CompactScored[]; results: { need_states?: { states: { id: number; name: string; share: number; agent_ids?: string[] }[] } | null } }>(`${COL}/${doc.id}/results`, "latest");
  const ns = res?.results?.need_states;
  return runCompare({ market: getMarket(doc.config.market as MarketCode), humans: humans as HumanRec[], scored: res?.scored ?? [],
    need_states: ns ? { states: ns.states.map(s => ({ id: s.id, name: s.name, share: s.share, agent_ids: s.agent_ids })) } : null }, runCtx(doc));
}


export { computeIndices };
