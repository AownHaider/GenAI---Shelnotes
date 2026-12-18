// Study lifecycle for the v2 research engine.
// create -> plan (sample population, assign designs and ELM depth) -> fieldwork
// batches (client- or n8n-driven, each well under the serverless time limit) ->
// analyse (SSR scoring, statistics) -> results; plus ask, human test, iterate.
import { randomUUID } from "node:crypto";
import { locale, priceBounds } from "./locale";
import { getAgents, getMarket, isMarket, sampleAgents, type Agent, type AudienceFilter, type MarketCode } from "./markets";
import { CATEGORIES, isCategory } from "./categories";
import { CHANNELS, processingDepth, type Channel, type Depth } from "./persona";
import type { AgentResponse, StudyConfig, StudyDesign } from "./protocol";
import { backendName, runAnalysis, runDesignCheck, runFieldwork } from "./runner";
import { addUsage, emptyUsage, llmConfig, llmMode, type Usage } from "./llm";
import { scoreResponses, type ScoredResponse } from "./analysis";
import { Rng, hashSeed } from "./rng";
import { screenStudyText } from "./guard";
import { store, StoreError } from "./store";

export const COL = "v2_studies";
export const BATCH_SIZE = 6;
// Every study runs the same interviews and analysis (claims, message, segments, need-states);
// the type only sets how many designs are tested. "redesign" and "claims" are kept so older
// studies still show a label, but new studies choose between the first two.
export const OBJECTIVES = {
  communication: "Test one design",
  pick_winner: "Compare designs",
  redesign: "Compare designs (current vs new)",
  claims: "Test one design",
  competitor: "Compare with a competitor",
} as const;
export const WIZARD_OBJECTIVES = ["communication", "pick_winner", "competitor"] as const;
export type Objective = keyof typeof OBJECTIVES;

export interface PlanItem { agent_id: string; design_id: string; depth: Depth; segment: number }
export interface StudyDoc {
  id: string; owner_uid: string; owner_email: string | null; created_at: string; updated_at: string;
  title: string; objective: Objective;
  status: "draft" | "fieldwork" | "analysing" | "complete" | "failed";
  config: Omit<StudyConfig, "designs"> & { designs: { id: string; label: string; competitor?: boolean; source?: string | null }[] };
  audience: AudienceFilter; audience_label: string; n_per_design: number; seed: number;
  plan: PlanItem[]; n_planned?: number; batches_total: number; batches_done: number[]; failed: number;
  usage: Usage; llm_mode: string; model: string; parent_id?: string | null; version: number;
  error?: string;
}

export class StudyError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
/** A study refused by the guardrail: the reason and text are logged for the owner. */
export class GuardError extends StudyError {
  constructor(message: string, readonly reason: string, readonly text: string) { super(message, 422); }
}

const s = (v: unknown, max: number, name: string) => {
  if (typeof v !== "string" || !v.trim()) throw new StudyError(`${name} is missing.`);
  if (v.trim().length > max) throw new StudyError(`${name} is too long: keep it to ${max} characters.`);
  return v.trim();
};
const money = (v: number, cur: string) => `${cur} ${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export interface CreateInput {
  title: string; objective: Objective; market: MarketCode; product_name: string; category: string; price: number; price_shown?: boolean;
  channel: Channel; channels: Channel[]; intended_message: string; claims: string[]; competitors?: string[];
  designs: { label: string; image: string; glance_image?: string; competitor?: boolean; source?: string }[];
  audience?: AudienceFilter; audience_label?: string; n_per_design?: number; parent_id?: string;
}

const MAX_IMAGE = 900_000;

export function parseCreate(body: Record<string, unknown>): CreateInput {
  if (!isMarket(body.market)) throw new StudyError("Choose a supported market.");
  if (!isCategory(body.category)) throw new StudyError("Choose a category.");
  const chans = (Array.isArray(body.channels) ? body.channels : [body.channel]).filter((c, i, a): c is Channel => typeof c === "string" && c in CHANNELS && a.indexOf(c) === i);
  if (!chans.length) throw new StudyError("Choose where shoppers meet the packaging.");
  const objective = (typeof body.objective === "string" && body.objective in OBJECTIVES ? body.objective : "communication") as Objective;
  // Without a shown price, a typical everyday price for the market only sets how closely consumers look.
  const price_shown = body.price_shown !== false;
  // The price goes into every consumer's prompt and sets the stakes of the decision, so it must be a plain
  // number within a sensible range for the market (see priceBounds).
  const pb = priceBounds(body.market), cur = locale(body.market).currency;
  const rawPrice = typeof body.price === "number" ? body.price : typeof body.price === "string" && /^\s*\d+(\.\d+)?\s*$/.test(body.price) ? Number(body.price) : NaN;
  const price = price_shown ? Math.round(rawPrice * 100) / 100 : locale(body.market).price_ref * 0.5;
  if (!Number.isFinite(price) || price < pb.min || price > pb.max) throw new StudyError(`Enter a shelf price between ${money(pb.min, cur)} and ${money(pb.max, cur)}, or judge the packaging without a price.`);
  const claims = Array.isArray(body.claims) ? body.claims.filter(c => typeof c === "string" && c.trim()).map(c => s(c, 140, "Each claim")) : [];
  if (claims.length < 1 || claims.length > 6) throw new StudyError("List between one and six claims, most important first.");
  const seen = new Set<string>();
  for (const c of claims) {
    const k = c.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(k)) throw new StudyError(`The claim "${c}" is listed twice. Each claim should be different.`);
    seen.add(k);
  }
  const designs = Array.isArray(body.designs) ? body.designs : [];
  if (designs.length < 1 || designs.length > 3) throw new StudyError("Upload between one and three designs.");
  const parsedDesigns = designs.map((d, i) => {
    const o = d as Record<string, unknown>;
    if (typeof o.image !== "string" || !/^data:image\/(png|jpeg|webp);base64,/.test(o.image) || o.image.length > MAX_IMAGE) throw new StudyError(`Design ${i + 1}: upload a PNG, JPEG or WebP under about 650 KB.`);
    const glance = typeof o.glance_image === "string" && /^data:image\//.test(o.glance_image) && o.glance_image.length < 200_000 ? o.glance_image : undefined;
    const source = typeof o.source === "string" && /^https:\/\/[^\s]{1,300}$/.test(o.source) ? o.source : undefined;
    return { label: typeof o.label === "string" && o.label.trim() ? o.label.trim().slice(0, 60) : `Design ${"ABC"[i]}`, image: o.image, glance_image: glance, competitor: i > 0 && o.competitor === true, source };
  });
  if (objective === "competitor" && (parsedDesigns.length < 2 || !parsedDesigns.some(d => d.competitor)))
    throw new StudyError("Add your packaging first, then at least one competitor's packaging.");
  const n = Math.round(Number(body.n_per_design ?? 60));
  // NaN would slip past the plan limit check (NaN > 50 is false), so anything that is not a number is refused.
  if (!Number.isFinite(n) || n < 20 || n > 200) throw new StudyError("Choose between 20 and 200 consumers per design.");
  const aud = (body.audience && typeof body.audience === "object" ? body.audience : {}) as AudienceFilter;
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter(x => typeof x === "string" || typeof x === "number").slice(0, 20) as never[] : undefined);
  // Guardrail: set-up text goes into every consumer's prompt, so markup and instructions aimed at the model are refused.
  const bad = screenStudyText({ title: String(body.title ?? ""), product_name: String(body.product_name ?? ""), intended_message: String(body.intended_message ?? ""), claims, competitors: Array.isArray(body.competitors) ? body.competitors.map(String) : [] });
  if (bad) throw new GuardError(bad.message, bad.reason, `${bad.field}: ${JSON.stringify(body[bad.field] ?? "").slice(0, 300)}`);
  return {
    title: s(body.title ?? body.product_name, 80, "Title"), objective, market: body.market, category: body.category,
    product_name: s(body.product_name, 80, "Product name"), price, price_shown, channel: chans[0], channels: chans,
    intended_message: s(body.intended_message, 400, "Intended message"), claims,
    competitors: Array.isArray(body.competitors) ? body.competitors.filter(c => typeof c === "string").map(c => (c as string).slice(0, 80)).slice(0, 5) : [],
    designs: parsedDesigns,
    audience: { age_bands: arr(aud.age_bands), sexes: arr(aud.sexes), urban: arr(aud.urban), regions: arr(aud.regions), education: arr(aud.education), income: arr(aud.income) },
    audience_label: typeof body.audience_label === "string" ? body.audience_label.slice(0, 200) : "Everyone in the market",
    n_per_design: n,
    parent_id: typeof body.parent_id === "string" ? body.parent_id.slice(0, 80) : undefined,
  };
}

/** Asks the model whether each upload is product packaging. If the check itself fails, every design passes. */
export async function checkPackaging(designs: { label: string; image: string; glance_image?: string }[], category: string, owner: { uid: string; email: string | null }) {
  // The small preview copy is enough to tell packaging from a photo, and stays under the provider's size limit at peak load.
  const list = designs.slice(0, 3).map((d, i) => ({ id: "ABC"[i], label: d.label || `Design ${"ABC"[i]}`, image: d.glance_image || d.image }));
  try {
    const out = await runDesignCheck({ designs: list.map(d => ({ id: d.id, image: d.image })), category }, { study_id: "", owner_uid: owner.uid, owner_email: owner.email });
    return list.map((d, i) => ({ id: d.id, label: d.label, ok: out.designs[i]?.ok !== false, what: out.designs[i]?.what ?? null, checked: out.designs[i]?.checked === true }));
  } catch {
    return list.map(d => ({ id: d.id, label: d.label, ok: true, what: null, checked: false }));
  }
}

export async function assertPackaging(designs: { label: string; image: string; glance_image?: string }[], category: string, owner: { uid: string; email: string | null }) {
  const bad = (await checkPackaging(designs, category, owner)).filter(d => !d.ok);
  if (bad.length) throw new StudyError(bad.map(d => `${d.label} does not look like product packaging${d.what ? ` (it looks like ${d.what.replace(/\.$/, "").toLowerCase()})` : ""}.`).join(" ") + " Upload a photo or design of the front of the package.", 422);
}

export async function createStudy(input: CreateInput, owner: { uid: string; email: string | null }) {
  const db = await store();
  const id = randomUUID();
  const seed = input.parent_id ? ((await db.get<StudyDoc>(COL, input.parent_id))?.seed ?? hashSeed(id)) : hashSeed(id);
  const market = getMarket(input.market);
  const designs: StudyDesign[] = input.designs.map((d, i) => ({ id: "ABC"[i], label: d.label, image: d.image, glance_image: d.glance_image, ...(d.competitor ? { competitor: true } : {}) }));
  const config: StudyConfig = {
    market: input.market, product_name: input.product_name, category: input.category as StudyConfig["category"], price: input.price, price_shown: input.price_shown !== false,
    currency: market.currency, channel: input.channels[0] ?? input.channel, channels: input.channels?.length ? input.channels : [input.channel], intended_message: input.intended_message,
    claims: input.claims.map((t, i) => ({ id: `c${i + 1}`, text: t })), designs, competitors: input.competitors,
  };
  // Plan: sample n x designs agents; monadic assignment balanced within segment.
  const nPer = input.n_per_design ?? 60;
  const total = nPer * designs.length;
  const agents = sampleAgents(input.market, total, input.audience ?? {}, seed);
  if (agents.length < 20) throw new StudyError("That audience is too narrow: fewer than 20 matching consumers. Loosen the filters.");
  const rng = new Rng(seed ^ 0x5bd1e995);
  const priceStakes = Math.min(1, input.price / locale(input.market).price_ref);
  const bySeg = new Map<number, Agent[]>();
  for (const a of agents) bySeg.set(a.segment, [...(bySeg.get(a.segment) ?? []), a]);
  const plan: PlanItem[] = [];
  let k = 0;
  for (const group of bySeg.values()) for (const a of group) {
    const d = designs[k++ % designs.length];
    // Places are spread evenly within each design: consumer k sees design k mod D in place (k div D) mod C.
    const ch = config.channels![Math.floor((k - 1) / designs.length) % config.channels!.length];
    plan.push({ agent_id: a.id, design_id: d.id, segment: a.segment, depth: processingDepth(a, CATEGORIES[config.category], ch, priceStakes, rng) });
  }
  rng.shuffle(plan);
  const now = new Date().toISOString();
  const doc: StudyDoc = {
    id, owner_uid: owner.uid, owner_email: owner.email, created_at: now, updated_at: now, title: input.title, objective: input.objective,
    status: "draft", config: { ...config, designs: designs.map((d, i) => ({ id: d.id, label: d.label, ...(d.competitor ? { competitor: true, source: input.designs[i].source ?? null } : {}) })) },
    audience: input.audience ?? {}, audience_label: input.audience_label ?? "Everyone", n_per_design: nPer, seed,
    plan, n_planned: plan.length, batches_total: Math.ceil(plan.length / BATCH_SIZE), batches_done: [], failed: 0, usage: emptyUsage(),
    llm_mode: llmMode(), model: llmConfig().model, parent_id: input.parent_id ?? null,
    version: input.parent_id ? ((await db.get<StudyDoc>(COL, input.parent_id))?.version ?? 1) + 1 : 1,
  };
  for (const d of designs) await db.set(`${COL}/${id}/designs`, d.id, { image: d.image, glance_image: d.glance_image ?? null, label: d.label });
  await db.set(COL, id, doc);
  return publicStudy(doc);
}

export function publicStudy(doc: StudyDoc) {
  const { plan, ...rest } = doc;
  return {
    ...rest,
    plan_summary: {
      total: plan.length,
      glance: plan.filter(p => p.depth.mode === "glance").length,
      segments: plan.map(p => p.segment),
      by_design: Object.fromEntries(doc.config.designs.map(d => [d.id, plan.filter(p => p.design_id === d.id).length])),
    },
  };
}

/** Study ids are UUIDs; anything else (slashes, dots, very long strings) is treated as missing before it reaches the store. */
export const validStudyId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(id);

export async function getStudy(id: string, uid: string): Promise<StudyDoc> {
  if (!validStudyId(id)) throw new StudyError("Study not found.", 404);
  const db = await store();
  const doc = await db.get<StudyDoc>(COL, id);
  if (!doc || doc.owner_uid !== uid) throw new StudyError("Study not found.", 404);
  return doc;
}

/** Deletes a customer's own study with its designs, responses, results, follow-up questions and real-shopper answers.
 *  Not touched: the plan's 30-day study count (v2_users), run logs (v2_runs) and flags (v2_flags). */
export async function deleteStudy(id: string, uid: string) {
  await getStudy(id, uid); // same 404 for a missing study and someone else's
  await (await store()).removeTree(COL, id);
  return { deleted: id };
}

export async function loadConfig(doc: StudyDoc): Promise<StudyConfig> {
  const db = await store();
  const designs: StudyDesign[] = [];
  for (const d of doc.config.designs) {
    const x = await db.get<{ image: string; glance_image: string | null }>(`${COL}/${doc.id}/designs`, d.id);
    if (!x) throw new StudyError("A design image is missing.", 500);
    designs.push({ id: d.id, label: d.label, image: x.image, glance_image: x.glance_image ?? undefined, ...(d.competitor ? { competitor: true } : {}) });
  }
  return { ...doc.config, designs };
}

export async function batchesDone(id: string): Promise<number[]> {
  const db = await store();
  return (await db.ids(`${COL}/${id}/responses`)).map(Number).filter(Number.isInteger).sort((x, y) => x - y);
}

/** Concurrency-safe: each batch writes only its own document (no shared counters). */
export async function runBatch(id: string, uid: string, batch: number) {
  const db = await store();
  const doc = await getStudy(id, uid);
  if (!Number.isInteger(batch) || batch < 0 || batch >= doc.batches_total) throw new StudyError("Invalid batch.");
  const key = String(batch).padStart(4, "0");
  if (await db.get(`${COL}/${id}/responses`, key)) return { batch, skipped: true, total: doc.batches_total };
  const cfg = await loadConfig(doc);
  const items = doc.plan.slice(batch * BATCH_SIZE, (batch + 1) * BATCH_SIZE);
  const agents = new Map(getAgents(doc.config.market).map(a => [a.id, a]));
  const { responses, scored, usage } = await runFieldwork({ cfg, seed: doc.seed + batch,
    items: items.map(p => ({ agent: agents.get(p.agent_id)!, design_id: p.design_id, depth: p.depth })) }, runCtx(doc));
  await db.set(`${COL}/${id}/responses`, key, { batch, responses, scored, usage, backend: backendName(), created_at: new Date().toISOString() });
  if (doc.status === "draft") await db.merge(COL, id, { status: "fieldwork", updated_at: new Date().toISOString() });
  return { batch, total: doc.batches_total, failed: responses.filter(r => r.error).length,
    preview: responses.filter(r => !r.error).slice(0, 2).map(r => ({ agent_id: r.agent_id, segment: agents.get(r.agent_id)?.segment ?? 0, mode: r.depth.mode, main_message: r.unaided.main_message, purchase_text: r.unaided.purchase_text })) };
}

async function responseDocs(id: string) {
  const db = await store();
  const docs = await db.list<{ batch: number; responses: AgentResponse[]; scored?: ScoredResponse[]; usage?: Usage }>(`${COL}/${id}/responses`, undefined, 1000);
  return docs.sort((a, b) => a.batch - b.batch);
}

export async function allResponses(id: string): Promise<AgentResponse[]> {
  return (await responseDocs(id)).flatMap(d => d.responses);
}

/** The run-log context for a study: runs are billed to the study's owner. */
export const runCtx = (doc: StudyDoc, isPublic = false) => ({ study_id: doc.id, owner_uid: doc.owner_uid, owner_email: doc.owner_email, public: isPublic });

export async function finalize(id: string, uid: string) {
  const db = await store();
  const doc = await getStudy(id, uid);
  const rdocs = await responseDocs(id);
  if (rdocs.length < doc.batches_total) throw new StudyError(`Fieldwork is not finished (${rdocs.length}/${doc.batches_total} batches).`, 409);
  await db.merge(COL, id, { status: "analysing", updated_at: new Date().toISOString() });
  try {
    const cfg = await loadConfig(doc);
    const responses = rdocs.flatMap(d => d.responses);
    const fieldUsage = rdocs.reduce((u, d) => (d.usage ? addUsage(u, d.usage) : u), emptyUsage());
    const planIds = new Set(doc.plan.map(p => p.agent_id));
    const agents = getAgents(doc.config.market).filter(a => planIds.has(a.id));
    const scored = rdocs.flatMap(d => d.scored ?? []);
    // studies fielded before scoring moved into the fieldwork step
    const unscored = rdocs.filter(d => !d.scored).flatMap(d => d.responses);
    if (unscored.length) scored.push(...await scoreResponses(cfg, new Map(agents.map(a => [a.id, a])), unscored, emptyUsage()));
    const { results, usage } = await runAnalysis({ cfg: { ...cfg, designs: cfg.designs.map(d => ({ id: d.id, label: d.label, image: "", ...(d.competitor ? { competitor: true } : {}) })) },
      market: getMarket(doc.config.market), agents, responses, scored, seed: doc.seed }, runCtx(doc));
    await db.set(`${COL}/${id}/results`, "latest", { generated_at: new Date().toISOString(), results, scored: compactScored(scored) });
    await db.merge(COL, id, { status: "complete", backend: backendName(), failed: responses.filter(r => r.error).length, usage: addUsage(fieldUsage, usage), updated_at: new Date().toISOString() });
    return { status: "complete" };
  } catch (e) {
    await db.merge(COL, id, { status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "analysis failed" });
    throw e;
  }
}

function compactScored(rows: ScoredResponse[]) {
  return rows.map(r => ({ a: r.agent_id, d: r.design_id, s: r.segment, m: r.mode === "glance" ? 0 : 1, mm: r.message_match, mh: r.message_hit, ta: r.took_away, c: r.choice,
    k: Object.fromEntries(Object.entries(r.ssr).map(([k, v]) => [k, [Math.round(v.mean * 100) / 100, Math.round(v.top2 * 1000) / 1000]])),
    cl: r.claims.map(c => [c.noticed, c.unaided, c.understood, Math.round(c.believe.top2 * 1000) / 1000]) }));
}

export async function getResults(id: string, uid: string) {
  const db = await store();
  const doc = await getStudy(id, uid);
  const res = doc.status === "complete" ? await db.get<{ generated_at: string; results: unknown }>(`${COL}/${id}/results`, "latest") : null;
  const done = doc.status === "complete" ? [] : await batchesDone(id);
  return { study: { ...publicStudy(doc), ...(doc.status === "complete" ? {} : { batches_done: done }) }, results: res?.results ?? null, generated_at: res?.generated_at ?? null };
}

/** Respondent drill-down: one consumer's profile + full interview. */
export async function getRespondent(id: string, uid: string, agentId: string) {
  const doc = await getStudy(id, uid);
  const agent = getAgents(doc.config.market).find(a => a.id === agentId);
  if (!agent || !doc.plan.some(p => p.agent_id === agentId)) throw new StudyError("Respondent not found.", 404);
  // Read only the batch that holds this consumer (the plan is split into batches in order), not every batch.
  const at = doc.plan.findIndex(p => p.agent_id === agentId);
  const one = await (await store()).get<{ responses: AgentResponse[] }>(`${COL}/${id}/responses`, String(Math.floor(at / BATCH_SIZE)).padStart(4, "0"));
  const resp = one?.responses.find(r => r.agent_id === agentId) ?? (await allResponses(id)).find(r => r.agent_id === agentId) ?? null;
  const seg = getMarket(doc.config.market).segments[agent.segment];
  return { agent: { ...agent, answers: undefined }, segment: { id: seg.id, name: seg.name }, response: resp };
}

export async function listStudies(uid: string) {
  const db = await store();
  // A study document carries its whole sampling plan; the list needs only a few fields.
  const docs = await db.list<StudyDoc>(COL, { field: "owner_uid", value: uid }, 200,
    ["title", "status", "config.market", "config.designs", "objective", "created_at", "n_per_design", "n_planned", "version", "parent_id"]);
  return docs.sort((a, b) => b.created_at.localeCompare(a.created_at)).map(d => ({
    id: d._id, title: d.title, status: d.status, market: d.config.market, objective: d.objective, created_at: d.created_at,
    designs: d.config.designs.length, n: d.n_planned ?? d.plan?.length ?? d.n_per_design * d.config.designs.length, version: d.version, parent_id: d.parent_id ?? null,
  }));
}
