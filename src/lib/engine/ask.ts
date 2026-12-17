// "Ask your market": follow-up questions to the same consumers who took part in
// fieldwork (they remember their own interview), to one segment, or to one person.
import { randomUUID } from "node:crypto";
import { getAgents, getMarket } from "./markets";
import { addUsage } from "./llm";
import { COL, StudyError, allResponses, getStudy, loadConfig, runCtx, type StudyDoc } from "./service";
import { runAsk } from "./runner";
import { store } from "./store";

export async function askMarket(id: string, uid: string, body: Record<string, unknown>) {
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 5 || question.length > 400) throw new StudyError("Ask a question of 5 to 400 characters.");
  const doc = await getStudy(id, uid);
  if (doc.status !== "complete") throw new StudyError("Finish fieldwork before asking follow-up questions.", 409);
  const cfg = await loadConfig(doc);
  const market = getMarket(doc.config.market);
  const agents = new Map(getAgents(doc.config.market).map(a => [a.id, a]));
  let responses = (await allResponses(id)).filter(r => !r.error);
  // Need-states exist only per study, so their members come from the saved results.
  let needState: { id: number; name: string } | null = null;
  if (typeof body.need_state === "number") {
    const res = await (await store()).get<{ results: { need_states?: { states: { id: number; name: string; agent_ids?: string[] }[] } | null } }>(`${COL}/${id}/results`, "latest");
    const ns = res?.results.need_states?.states.find(x => x.id === body.need_state);
    if (!ns?.agent_ids?.length) throw new StudyError("That need-state is not available for this study. Run the study again to ask need-states.", 404);
    const members = new Set(ns.agent_ids);
    responses = responses.filter(r => members.has(r.agent_id));
    needState = { id: ns.id, name: ns.name };
  }
  const { usage, ...out } = await runAsk({
    question, seed: doc.seed, n: Number(body.n) || 12,
    segment: !needState && typeof body.segment === "number" ? body.segment : null,
    agent_id: typeof body.agent_id === "string" ? body.agent_id : null,
    market: doc.config.market, segment_names: market.segments.map(s => s.name ?? s.id),
    designs: cfg.designs.map(d => ({ id: d.id, image: d.image, glance_image: d.glance_image })),
    pool: responses.filter(r => agents.has(r.agent_id)).map(r => ({ agent: agents.get(r.agent_id)!, response: r })),
  }, runCtx(doc));
  const askId = randomUUID();
  const record = { id: askId, ...out, ...(needState ? { target: { need_state: needState.id, name: needState.name } } : {}), created_at: new Date().toISOString() };
  const db = await store();
  await db.set(`${COL}/${id}/asks`, askId, record);
  const fresh = (await db.get<StudyDoc>(COL, id))!;
  await db.merge(COL, id, { usage: addUsage(fresh.usage, usage), asks_used: ((fresh as StudyDoc & { asks_used?: number }).asks_used ?? 0) + 1 });
  return record;
}

export async function listAsks(id: string, uid: string) {
  await getStudy(id, uid);
  const db = await store();
  return (await db.list<{ created_at: string }>(`${COL}/${id}/asks`, undefined, 100)).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
