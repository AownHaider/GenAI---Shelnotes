// "Ask your market": follow-up questions to the same consumers who took part in
// fieldwork (they remember their own interview), to one segment, or to one person.
import { randomUUID } from "node:crypto";
import { getAgents, getMarket } from "./markets";
import { groundingText } from "./persona";
import { chatBatch, chatJson, emptyUsage, addUsage, type Usage } from "./llm";
import { COL, StudyError, allResponses, getStudy, loadConfig, type StudyDoc } from "./service";
import { store } from "./store";
import { Rng, hashSeed } from "./rng";

interface AskAnswer { answer: string; stance: "positive" | "mixed" | "negative" | "unsure" }

export async function askMarket(id: string, uid: string, body: Record<string, unknown>) {
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 5 || question.length > 400) throw new StudyError("Ask a question of 5 to 400 characters.");
  const doc = await getStudy(id, uid);
  if (doc.status !== "complete") throw new StudyError("Finish fieldwork before asking follow-up questions.", 409);
  const cfg = await loadConfig(doc);
  const market = getMarket(doc.config.market);
  const agents = new Map(getAgents(doc.config.market).map(a => [a.id, a]));
  const responses = new Map((await allResponses(id)).filter(r => !r.error).map(r => [r.agent_id, r]));
  let pool = doc.plan.map(p => p.agent_id).filter(a => responses.has(a));
  const segment = typeof body.segment === "number" ? body.segment : null;
  const agentId = typeof body.agent_id === "string" ? body.agent_id : null;
  if (agentId) pool = pool.filter(a => a === agentId);
  else if (segment !== null) pool = pool.filter(a => agents.get(a)?.segment === segment);
  if (!pool.length) throw new StudyError("No consumers match that selection.", 404);
  const n = agentId ? 1 : Math.max(4, Math.min(Number(body.n) || 12, 24));
  const rng = new Rng(hashSeed(question) ^ doc.seed);
  const chosen = rng.shuffle([...pool]).slice(0, n);
  const usage: Usage = emptyUsage();
  const reqs = chosen.map(aid => {
    const a = agents.get(aid)!, r = responses.get(aid)!;
    const design = cfg.designs.find(d => d.id === r.design_id)!;
    return {
      system: [
        "You are the specific person described below, in a follow-up conversation with a researcher after a packaging interview. Answer only as this person, in their own everyday words, one to three sentences. Be honest, including indifference or doubt. Never mention being an AI or a persona.",
        "", "ABOUT YOU:", groundingText(a, doc.config.market),
        "", "WHAT YOU SAID IN THE INTERVIEW:",
        `Main message you took away: ${r.unaided.main_message}`, `Overall: ${r.unaided.appeal_text}`, `Buying: ${r.unaided.purchase_text}`,
        `Liked: ${r.unaided.likes}. Disliked: ${r.unaided.dislikes}.`,
      ].join("\n"),
      user: `The researcher asks: "${question}"\nReply in JSON with answer (your reply) and stance (positive, mixed, negative or unsure).`,
      images: [{ url: r.depth.mode === "glance" && design.glance_image ? design.glance_image : design.image, detail: "low" as const }],
      schemaName: "ask", schema: { type: "object", additionalProperties: false, required: ["answer", "stance"], properties: { answer: { type: "string" }, stance: { type: "string", enum: ["positive", "mixed", "negative", "unsure"] } } },
      seed: hashSeed(aid + question) % 100000,
      mock: () => ({ answer: rng.pick(["Honestly it depends on the price.", "I'd want to taste it first.", "Yes, that would make me more interested.", "Not really, I wouldn't notice that."]), stance: rng.pick(["positive", "mixed", "negative", "unsure"]) }),
    };
  });
  const res = await chatBatch<AskAnswer>(reqs, usage);
  const answers = chosen.map((aid, i) => {
    const a = agents.get(aid)!;
    const r = res[i];
    return { agent_id: aid, segment: a.segment, segment_name: market.segments[a.segment]?.name ?? "", who: `${a.age}, ${a.sex}, ${a.urban ?? ""} ${a.region ?? ""}`.trim(),
      ...(r.ok ? { answer: String(r.value.answer).slice(0, 600), stance: r.value.stance } : { answer: null, stance: null, error: r.error }) };
  }).filter(a => a.answer);
  const counts = { positive: 0, mixed: 0, negative: 0, unsure: 0 } as Record<string, number>;
  answers.forEach(a => { if (a.stance) counts[a.stance] = (counts[a.stance] ?? 0) + 1; });
  let summary = "";
  if (answers.length > 1) {
    const s = await chatJson<{ summary: string }>({
      system: "You summarise consumer answers for a brand manager. Be specific and faithful: report the balance of views and the main reasons, quote short phrases, and do not invent anything not said. Two to four sentences.",
      user: `Question: ${question}\nAnswers:\n${answers.map(a => `- [${a.segment_name}] ${a.answer}`).join("\n")}\nReturn JSON with summary.`,
      schemaName: "summary", schema: { type: "object", additionalProperties: false, required: ["summary"], properties: { summary: { type: "string" } } },
      mock: () => ({ summary: `Views were split (${counts.positive} positive, ${counts.mixed} mixed, ${counts.negative} negative). Price and taste came up most.` }),
    }, usage).catch(() => ({ summary: "" }));
    summary = s.summary;
  }
  const askId = randomUUID();
  const record = { id: askId, question, target: agentId ? { agent_id: agentId } : segment !== null ? { segment } : { all: true }, answers, counts, summary, created_at: new Date().toISOString() };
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
