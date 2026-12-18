// Runs a pipeline step. In production every step is an n8n workflow
// (N8N_BASE_URL + N8N_WEBHOOK_SECRET): the app only sampled the consumers,
// stores results and serves pages. Without n8n (local development) the same
// pipeline functions run here, with the same model calls.
import {
  StepError, analyseStudy, askCollect, askFinish, askRequests, askSelect, askSummaryRequest, checkAnalysis, checkFieldwork,
  compareHumans, decode, designCheckRead, designCheckRequests, redesignRead, redesignRequests, competitorSearches, competitorDbCandidates, competitorWebRequest, competitorWebPages, competitorFromPage, competitorChecks, competitorRank, fieldworkAssemble, fieldworkStage1, fieldworkStage2, readChatResponse, scoreBatch, scoreShopper,
  type AnalysisInput, type AskInput, type DesignCheckInput, type CompactScored, type FieldworkInput, type HumanRec, type ShopperInput, type RedesignInput, type CompetitorFindInput, type WireRequest, type WireResult,
} from "./pipeline";
import type { AgentResponse, AidedAnswer, UnaidedAnswer } from "./protocol";
import type { ScoredResponse } from "./analysis";
import type { MarketPack } from "./markets";
import { emptyUsage, llmConfig, llmMode, type Usage } from "./llm";
import { recorded, type RunCtx } from "./runlog";

export type Step = "fieldwork" | "analyse" | "ask" | "shopper" | "compare" | "check" | "redesign" | "competitors";
export const STEP_PATH: Record<Step, string> = {
  fieldwork: "shelfnotes-v2-fieldwork", analyse: "shelfnotes-v2-analyse", ask: "shelfnotes-v2-ask",
  shopper: "shelfnotes-v2-shopper", compare: "shelfnotes-v2-compare", check: "shelfnotes-v2-check",
  redesign: "shelfnotes-v2-redesign", competitors: "shelfnotes-v2-competitors",
};

export function n8nBase() {
  const base = process.env.N8N_BASE_URL?.trim().replace(/\/+$/, "");
  // SHELFNOTES_N8N_SECRET is v2's own; N8N_WEBHOOK_SECRET belongs to the v1 workflows.
  const secret = process.env.SHELFNOTES_N8N_SECRET?.trim() || process.env.N8N_WEBHOOK_SECRET?.trim();
  return base && secret ? { base, secret, suffix: process.env.N8N_PATH_SUFFIX?.trim() ?? "" } : null;
}
export const backendName = () => (n8nBase() ? "n8n" : "local");

// What each step is called when it fails, in words a customer understands.
const STEP_NAME: Record<Step, string> = {
  fieldwork: "The interview service", analyse: "The analysis service", ask: "The follow-up question service",
  shopper: "The scoring service for real shoppers", compare: "The real-shopper comparison", check: "The packaging check",
  redesign: "The redesign service", competitors: "The competitor search",
};
const TRY_AGAIN = "Nothing you entered was lost. Please try again in a minute.";

async function viaN8n<T>(step: Step, payload: unknown, timeoutMs: number): Promise<T> {
  const n = n8nBase()!;
  let res: Response;
  try {
    res = await fetch(`${n.base}/${STEP_PATH[step]}${n.suffix}`, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs),
      headers: { "Content-Type": "application/json", "X-ShelfNotes-Key": n.secret }, body: JSON.stringify(payload),
    });
  } catch (e) {
    const timedOut = e instanceof Error && /timeout|abort/i.test(e.name + e.message);
    throw new StepError(`${STEP_NAME[step]} ${timedOut ? "took too long to answer" : "could not be reached"}. ${TRY_AGAIN}`, timedOut ? 504 : 503);
  }
  const data = await res.json().catch(() => null) as (T & { error?: string; status?: number }) | null;
  // n8n answers 422 when a step rejects its input: pass that message on as it is.
  if (data?.error && (res.status === 422 || (data.status && data.status < 500))) throw new StepError(data.error, data.status ?? 422);
  // An unregistered webhook (the workflow is switched off) answers 404.
  if (res.status === 404) throw new StepError(`${STEP_NAME[step]} is switched off at the moment. ${TRY_AGAIN}`, 503);
  if (!res.ok || !data || data.error) throw new StepError(`${STEP_NAME[step]} ran into a problem${data?.error ? ` (${data.error.slice(0, 160)})` : ""}. ${TRY_AGAIN}`, 502);
  return data;
}

// ---------------------------------------------------------------------------
// Local execution of model calls (same wire format as the n8n HTTP nodes)
// ---------------------------------------------------------------------------
async function execWire(reqs: WireRequest[], concurrency = 8): Promise<WireResult[]> {
  const cfg = llmConfig();
  const out: WireResult[] = new Array(reqs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, reqs.length) }, async () => {
    while (next < reqs.length) {
      const k = next++, r = reqs[k];
      if (r.demo_content !== undefined) { out[k] = readChatResponse(r.index, null, r.demo_content); continue; }
      let last: WireResult = { index: r.index, ok: false, content: null, error: "not attempted", usage: null };
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST", signal: AbortSignal.timeout(120_000),
          headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", "X-Title": "ShelfNotes" },
          body: JSON.stringify(r.body),
        }).catch(() => null);
        const body = res ? await res.json().catch(() => null) : null;
        last = readChatResponse(r.index, { statusCode: res?.status ?? 599, body: body ?? { error: { message: "no response" } } });
        if (last.ok || (res && res.status < 500 && res.status !== 429)) break;
        await new Promise(s => setTimeout(s, 800 * (attempt + 1)));
      }
      out[k] = last;
    }
  }));
  return out;
}

function needModel() {
  if (llmMode() === "unconfigured") throw new StepError("Live AI is not configured on this server yet.", 503);
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
export interface FieldworkOut { responses: AgentResponse[]; scored: ScoredResponse[]; usage: Usage }

export async function runFieldwork(input: Omit<FieldworkInput, "model" | "demo">, ctx?: RunCtx): Promise<FieldworkOut> {
  return recorded("fieldwork", ctx, backendName(), () => fieldworkStep(input));
}
async function fieldworkStep(input: Omit<FieldworkInput, "model" | "demo">): Promise<FieldworkOut> {
  const full: FieldworkInput = { ...input, model: llmConfig().model, demo: llmMode() === "mock" };
  if (n8nBase()) return viaN8n<FieldworkOut>("fieldwork", { ...full, embed_model: llmConfig().embedModel }, 280_000);
  needModel();
  checkFieldwork(full);
  const usage = emptyUsage(), n = full.items.length;
  const s1 = decode<UnaidedAnswer>(await execWire(fieldworkStage1(full)), n, usage);
  const s2 = decode<AidedAnswer>(await execWire(fieldworkStage2(full, s1)), n, usage);
  const responses = fieldworkAssemble(full, s1, s2);
  const scored = await scoreBatch(full, responses, usage);
  return { responses, scored, usage };
}

export async function runAnalysis(input: AnalysisInput, ctx?: RunCtx): Promise<{ results: Awaited<ReturnType<typeof analyseStudy>>; usage: Usage }> {
  return recorded("analyse", ctx, backendName(), () => analyseStep(input));
}
async function analyseStep(input: AnalysisInput): Promise<{ results: Awaited<ReturnType<typeof analyseStudy>>; usage: Usage }> {
  if (n8nBase()) return viaN8n("analyse", { ...input, demo: llmMode() === "mock", embed_model: llmConfig().embedModel }, 280_000);
  checkAnalysis(input);
  const usage = emptyUsage();
  return { results: await analyseStudy(input, usage), usage };
}

export type AskOut = ReturnType<typeof askFinish> & { usage: Usage };
export async function runAsk(input: Omit<AskInput, "model" | "demo">, ctx?: RunCtx): Promise<AskOut> {
  return recorded("ask", ctx, backendName(), () => askStep(input));
}
async function askStep(input: Omit<AskInput, "model" | "demo">): Promise<AskOut> {
  const full: AskInput = { ...input, model: llmConfig().model, demo: llmMode() === "mock" };
  if (n8nBase()) return viaN8n<AskOut>("ask", full, 280_000);
  needModel();
  const usage = emptyUsage();
  const chosen = askSelect(full);
  const res = decode<{ answer: string; stance: "positive" | "mixed" | "negative" | "unsure" }>(await execWire(askRequests(full, chosen)), chosen.length, usage);
  const collected = askCollect(full, chosen, res);
  const sreq = askSummaryRequest(full, collected);
  const summary = sreq ? decode<{ summary: string }>(await execWire([sreq]), 1, usage)[0] : null;
  return { ...askFinish(full, collected, summary), usage };
}

export type ShopperOut = Awaited<ReturnType<typeof scoreShopper>> & { usage: Usage };
export async function runShopper(input: ShopperInput, ctx?: RunCtx): Promise<ShopperOut> {
  return recorded("shopper", ctx, backendName(), () => shopperStep(input));
}
async function shopperStep(input: ShopperInput): Promise<ShopperOut> {
  if (n8nBase()) return viaN8n<ShopperOut>("shopper", { ...input, demo: llmMode() === "mock", embed_model: llmConfig().embedModel }, 110_000);
  needModel();
  const usage = emptyUsage();
  return { ...(await scoreShopper(input, usage)), usage };
}

export async function runCompare(input: Parameters<typeof compareHumans>[0], ctx?: RunCtx): Promise<ReturnType<typeof compareHumans>> {
  return recorded("compare", ctx, backendName(), async () => (n8nBase() ? viaN8n<ReturnType<typeof compareHumans>>("compare", input, 60_000) : compareHumans(input)), () => undefined);
}

export type DesignCheckOut = ReturnType<typeof designCheckRead>;
export async function runDesignCheck(input: Omit<DesignCheckInput, "model" | "demo">, ctx?: RunCtx): Promise<DesignCheckOut> {
  return recorded("check", ctx, backendName(), () => checkStep(input));
}
async function checkStep(input: Omit<DesignCheckInput, "model" | "demo">): Promise<DesignCheckOut> {
  const full: DesignCheckInput = { ...input, model: llmConfig().model, demo: llmMode() === "mock" };
  if (n8nBase()) return viaN8n<DesignCheckOut>("check", full, 60_000);
  needModel();
  return designCheckRead(full, await execWire(designCheckRequests(full)));
}

export type RedesignOut = ReturnType<typeof redesignRead>;
/** Draws the study's fixes onto the packaging with an image model (n8n workflow "G09 Suggest redesign"). */
export async function runRedesign(input: Omit<RedesignInput, "demo">, ctx?: RunCtx): Promise<RedesignOut> {
  return recorded("redesign", ctx, backendName(), async () => {
    const full: RedesignInput = { ...input, demo: llmMode() === "mock" };
    if (n8nBase()) return viaN8n<RedesignOut>("redesign", full, 150_000);
    needModel();
    const [req] = redesignRequests(full);
    if (req.demo_content !== undefined) return redesignRead(full, [req]);
    const cfg = llmConfig();
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(140_000),
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", "X-Title": "ShelfNotes" }, body: JSON.stringify(req.body),
    }).catch(() => null);
    return redesignRead(full, [{ statusCode: res?.status ?? 599, body: res ? await res.json().catch(() => null) : { error: { message: "no response" } } }]);
  });
}

export type CompetitorOut = ReturnType<typeof competitorRank>;
/** Finds a competitor's packaging (n8n workflow "G09 Find competitor packaging"). */
export async function runFindCompetitor(input: Omit<CompetitorFindInput, "model" | "demo">, ctx?: RunCtx): Promise<CompetitorOut> {
  return recorded("competitors", ctx, backendName(), async () => {
    const full: CompetitorFindInput = { ...input, model: llmConfig().model, demo: llmMode() === "mock" };
    if (n8nBase()) return viaN8n<CompetitorOut>("competitors", full, 120_000);
    needModel();
    const found = [];
    for (const s of competitorSearches(full)) {
      let body: unknown = null;
      for (const url of [s.url, s.fallback]) {
        for (let a = 0; a < 3 && !body; a++) {
          const r = await fetch(url, { headers: { "User-Agent": "ShelfNotes-research/1.0 (DISC 472 student project)" }, signal: AbortSignal.timeout(20_000) }).then(x => x.json()).catch(() => null) as { products?: unknown[] } | null;
          if (r && Array.isArray(r.products)) body = r; else await new Promise(ok => setTimeout(ok, 1500 * (a + 1)));
        }
        if (body) break;
      }
      found.push(body ?? {});
    }
    let cands = competitorDbCandidates(full, found);
    // Too little in the open databases: search the web for product pages and read their photos.
    if (cands.length < 3) {
      const web = await execWire([competitorWebRequest(full)]);
      const raw = web[0]?.ok ? { choices: [{ message: { content: web[0].content } }] } : null;
      const pages = raw ? competitorWebPages(raw) : [];
      const got = await Promise.all(pages.map(u => fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; ShelfNotes-research/1.0)" }, signal: AbortSignal.timeout(10_000) }).then(r => r.text()).catch(() => "")));
      cands = cands.concat(pages.map((u, i) => competitorFromPage(full, u, got[i])).filter((c): c is NonNullable<typeof c> => !!c));
    }
    const reqs = competitorChecks(full, cands);
    if (reqs[0]?.skip) return competitorRank(full, reqs, []);
    return competitorRank(full, reqs, await execWire(reqs));
  });
}
