// End-to-end demo study with every step routed through the generated n8n
// workflows (run locally by sim.mjs), then compared with the local runner.
//   SHELFNOTES_MOCK_LLM=1 SHELFNOTES_DEV_STORE=1 npx tsx scripts/n8n/sim-e2e.ts <workflow dir>
import fs from "node:fs";
import path from "node:path";
import { runWorkflow } from "./sim.mjs";

const dir = process.argv[2] ?? path.resolve("n8n");
const wfs: Record<string, unknown> = {};
for (const f of fs.readdirSync(dir).filter(f => /^shelfnotes-v2-(fieldwork|analyse|ask|shopper|compare)\.json$/.test(f))) {
  const wf = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const hook = wf.nodes.find((n: { type: string }) => n.type.endsWith("webhook")).parameters.path.replace(/-test$/, "");
  wfs[hook] = wf;
}
const calls: Record<string, number> = {};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  if (!u.startsWith("http://n8n.sim/")) return realFetch(url, init);
  const hook = u.slice("http://n8n.sim/".length);
  calls[hook] = (calls[hook] ?? 0) + 1;
  const res = await runWorkflow(wfs[hook], JSON.parse(String(init?.body)));
  return new Response(JSON.stringify(res.body), { status: res.status, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

async function study(label: string) {
  const { parseCreate, createStudy, runBatch, finalize, getResults } = await import("../../src/lib/engine/service");
  const { askMarket } = await import("../../src/lib/engine/ask");
  const { submitHuman, humanComparison, publicStudyInfo } = await import("../../src/lib/engine/human");
  const png = "data:image/png;base64," + fs.readFileSync(path.join(process.env.TMPDIR ?? "/tmp", "packA.png")).toString("base64");
  const input = parseCreate({
    title: "Sim " + label, objective: "pick_winner", market: "GBR", product_name: "After Hours Protein Bar", category: "snacks",
    price: 2.5, channel: "supermarket", intended_message: "A high protein bar with no added sugar for a guilt-free late night snack",
    claims: ["20g protein", "No added sugar"], designs: [{ label: "Dark night", image: png }, { label: "Bright day", image: png }], n_per_design: 20,
  });
  const st = await createStudy(input, { uid: "dev-user", email: null });
  for (let b = 0; b < st.batches_total; b++) await runBatch(st.id, "dev-user", b);
  await finalize(st.id, "dev-user");
  const r = await getResults(st.id, "dev-user") as { results: any };
  const ask = await askMarket(st.id, "dev-user", { question: "Would a smaller pack at a lower price change your mind?" });
  const info = await publicStudyInfo(st.id) as any;
  const screener = Object.fromEntries(info.screener.map((q: any) => [q.code, q.scale[0] + 1]));
  const sh = await submitHuman(st.id, { design_id: info.design.id, screener, demographics: { age: 30, sex: "female" },
    unaided: { main_message: "a protein bar", purchase_text: "I might buy it", appeal_text: "looks nice", clarity_text: "clear", value_text: "a bit pricey" },
    claims: [{ claim_id: "C1", noticed: "yes", belief_text: "probably true" }], stated: { purchase_intent: 3, appeal: 4 } });
  const { getStudy } = await import("../../src/lib/engine/service");
  const cmp = await humanComparison(await getStudy(st.id, "dev-user"));
  return { verdict: r.results.verdict, kpi: r.results.designs[0].kpis.purchase_intent.mean, needs: r.results.designs[0].need_states?.k,
    ask: { n: ask.answers.length, summary: ask.summary.slice(0, 80) }, shopper: sh, compare: { n: cmp.n, warnings: cmp.warnings.length } };
}

async function main() {
  process.env.N8N_BASE_URL = process.env.REAL_N8N_BASE ?? "http://n8n.sim";
  process.env.N8N_WEBHOOK_SECRET = "sim";
  const viaN8n = await study("n8n");
  console.log("n8n calls", calls);
  console.log(JSON.stringify(viaN8n, null, 1).slice(0, 1500));
  // same inputs through the local runner must give identical outputs
  const svc = await import("../../src/lib/engine/service");
  const runner = await import("../../src/lib/engine/runner");
  const { getAgents, getMarket } = await import("../../src/lib/engine/markets");
  const { store } = await import("../../src/lib/engine/store");
  const db = await store();
  const studies = await svc.listStudies("dev-user");
  const doc = await svc.getStudy(studies.find(s => s.title === "Sim n8n")!.id, "dev-user");
  const cfg = await svc.loadConfig(doc);
  const agents = new Map(getAgents(doc.config.market).map(a => [a.id, a]));
  const items = doc.plan.slice(0, svc.BATCH_SIZE).map(p => ({ agent: agents.get(p.agent_id)!, design_id: p.design_id, depth: p.depth }));
  const stored = await db.get<any>(`${svc.COL}/${doc.id}/responses`, "0000");
  delete process.env.N8N_BASE_URL;
  const local = await runner.runFieldwork({ cfg, seed: doc.seed, items });
  console.log("fieldwork batch identical:", JSON.stringify(local.responses) === JSON.stringify(stored.responses), JSON.stringify(local.scored) === JSON.stringify(stored.scored));
  const rdocs = (await db.list<any>(`${svc.COL}/${doc.id}/responses`, undefined, 1000)).sort((a, b) => a.batch - b.batch);
  const planIds = new Set(doc.plan.map(p => p.agent_id));
  const input = { cfg: { ...cfg, designs: cfg.designs.map(d => ({ id: d.id, label: d.label, image: "" })) }, market: getMarket(doc.config.market),
    agents: getAgents(doc.config.market).filter(a => planIds.has(a.id)), responses: rdocs.flatMap(d => d.responses), scored: rdocs.flatMap(d => d.scored), seed: doc.seed };
  const la = await runner.runAnalysis(input);
  const res = await db.get<any>(`${svc.COL}/${doc.id}/results`, "latest");
  console.log("analysis identical:", JSON.stringify(la.results) === JSON.stringify(res.results));
}
main().catch(e => { console.error(e); process.exit(1); });
