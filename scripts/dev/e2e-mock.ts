// End-to-end engine test with mock LLM + file store:
//   SHELFNOTES_MOCK_LLM=1 SHELFNOTES_DEV_STORE=1 npx tsx scripts/dev/e2e-mock.ts
import { createStudy, runBatch, finalize, getResults, parseCreate } from "../../src/lib/engine/service";
import { MARKET_CODES, classify, getAgents, getMarket } from "../../src/lib/engine/markets";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function main() {
  // classifier parity with sklearn posteriors stored on agents
  for (const m of MARKET_CODES) {
    const ag = getAgents(m).slice(0, 300);
    let agree = 0, maxdiff = 0;
    for (const a of ag) {
      const c = classify(m, a.answers);
      if (c.segment === a.segment) agree++;
      maxdiff = Math.max(maxdiff, ...c.posterior.map((p, i) => Math.abs(p - a.segment_posterior[i])));
    }
    console.log(m, "classifier agreement", agree, "/", ag.length, "max posterior diff", maxdiff.toFixed(3), "segments", getMarket(m).segments.length);
  }
  const input = parseCreate({
    title: "Mock protein bar", objective: "pick_winner", market: "PAK", product_name: "After Hours Protein Bar", category: "snacks",
    price: 350, channel: "supermarket", intended_message: "A high protein bar with no added sugar for a guilt-free late night snack",
    claims: ["20g protein", "No added sugar", "Made with real dates"], designs: [{ label: "Dark night", image: png }, { label: "Bright day", image: png }],
    n_per_design: 30,
  });
  const st = await createStudy(input, { uid: "dev-user", email: null });
  console.log("created", st.id, st.plan_summary, "batches", st.batches_total);
  for (let b = 0; b < st.batches_total; b++) await runBatch(st.id, "dev-user", b);
  await finalize(st.id, "dev-user");
  const r = await getResults(st.id, "dev-user") as { results: any; study: any };
  const d0 = r.results.designs[0];
  console.log("usage", r.study.usage);
  console.log("verdict", JSON.stringify(r.results.verdict, null, 1));
  console.log("kpis A", Object.fromEntries(Object.entries(d0.kpis).map(([k, v]: any) => [k, [v.mean.value, v.mean.lo, v.mean.hi]])));
  console.log("claims A", d0.claims.map((c: any) => [c.text, c.unaided.value, c.noticed.value, c.understood.value, c.believed.value]));
  console.log("drivers", JSON.stringify(d0.drivers));
  console.log("choice", JSON.stringify(r.results.choice.overall.map((x: any) => [x.label, x.share.value])), "comparison", JSON.stringify(r.results.comparison));
  console.log("segments", d0.segments.map((s: any) => [s.name, s.n, s.purchase_intent]));
  console.log("themes dislikes", d0.themes.dislikes.map((t: any) => [t.label, t.count]));
  console.log("ladders", d0.ladders.values.slice(0, 3), "depth", d0.depth, d0.by_depth);
  console.log("benefits", r.results.benefits.slice(0, 3).map((b: any) => [b.label, b.overall, b.by_segment]));
}
main().catch(e => { console.error(e); process.exit(1); });
