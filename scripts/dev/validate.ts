/**
 * Held-out validation: do grounded synthetic consumers reproduce real answer
 * distributions on WVS questions they were NOT grounded on, better than a
 * "chat persona" that only gets a demographic label?
 *
 * Targets come from the raw WVS CSVs (local only, never committed): each real
 * respondent is assigned to a segment with the same classifier the app uses,
 * and per-segment answer distributions are tabulated (WVS weight). Only the
 * aggregate divergences are written out.
 *
 *   OPENROUTER_API_KEY=... npx tsx scripts/dev/validate.ts [perSegment=30]
 *   SHELFNOTES_MOCK_LLM=1 npx tsx scripts/dev/validate.ts 5     (pipeline check)
 *
 * Writes src/data/validation.json (shown on the Method page).
 */
import fs from "node:fs";
import path from "node:path";
import { MARKET_CODES, getAgents, getMarket, classify, type Agent, type MarketCode } from "../../src/lib/engine/markets";
import { groundingText } from "../../src/lib/engine/persona";
import { chatJson, emptyUsage, llmMode, llmConfig, type Usage } from "../../src/lib/engine/llm";
import { jsd } from "../../src/lib/engine/stats";
import { Rng } from "../../src/lib/engine/rng";

const WVS_DIR = process.env.WVS_DIR ?? "/home/user/wvs_data";
const PER_SEG = Number(process.argv[2] ?? 30);

/** Held-out items: none of these is used for grounding, indices or segmentation. 10-point items are binned in pairs. */
const HELD_OUT: { code: string; text: string; options: string[]; bins?: number[][] }[] = [
  { code: "Q27", text: "One of my main goals in life has been to make my parents proud.", options: ["Agree strongly", "Agree", "Disagree", "Strongly disagree"] },
  { code: "Q71", text: "How much confidence do you have in the government (in your nation's capital)?", options: ["A great deal", "Quite a lot", "Not very much", "None at all"] },
  { code: "Q131", text: "How secure do you feel these days in your neighbourhood?", options: ["Very secure", "Quite secure", "Not very secure", "Not at all secure"] },
  { code: "Q199", text: "How interested would you say you are in politics?", options: ["Very interested", "Somewhat interested", "Not very interested", "Not at all interested"] },
  { code: "Q106", text: "On a scale from 1 to 10, where 1 means 'incomes should be made more equal' and 10 means 'there should be greater incentives for individual effort', where do you stand?", options: scale10(), bins: pairs() },
  { code: "Q108", text: "On a scale from 1 to 10, where 1 means 'the government should take more responsibility to ensure everyone is provided for' and 10 means 'people should take more responsibility to provide for themselves', where do you stand?", options: scale10(), bins: pairs() },
  { code: "Q110", text: "On a scale from 1 to 10, where 1 means 'in the long run, hard work usually brings a better life' and 10 means 'hard work doesn't generally bring success, it's more a matter of luck and connections', where do you stand?", options: scale10(), bins: pairs() },
];
function scale10() { return Array.from({ length: 10 }, (_, i) => String(i + 1)); }
function pairs() { return [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]]; }
const nCats = (it: (typeof HELD_OUT)[number]) => (it.bins ? it.bins.length : it.options.length);
const cat = (it: (typeof HELD_OUT)[number], v: number) => (it.bins ? it.bins.findIndex(b => b.includes(v)) : v - 1);

// ---------- real targets ----------
function realTargets(code: MarketCode) {
  const file = path.join(WVS_DIR, `${code.toLowerCase()}.csv`);
  const lines = fs.readFileSync(file, "utf8").trim().split(/\r?\n/);
  const head = lines[0].split(",");
  const col = (name: string) => head.indexOf(name);
  const m = getMarket(code);
  const k = m.segmentation.k;
  const wCol = col("W_WEIGHT");
  const dist = HELD_OUT.map(it => Array.from({ length: k }, () => new Array(nCats(it)).fill(0)));
  const segW = new Array(k).fill(0);
  const itemCols = Object.keys(m.items).map(c => [c, col(c)] as const);
  for (const line of lines.slice(1)) {
    const f = line.split(",");
    const ans: Record<string, number | null> = {};
    for (const [c, i] of itemCols) { const v = Number(f[i]); ans[c] = i >= 0 && v > 0 ? v : null; }
    const r = classify(code, ans);
    if (r.missing_features.length > 2) continue;
    const w = wCol >= 0 ? Number(f[wCol]) || 1 : 1;
    segW[r.segment] += w;
    HELD_OUT.forEach((it, j) => {
      const v = Number(f[col(it.code)]);
      const c = v > 0 ? cat(it, v) : -1;
      if (c >= 0) dist[j][r.segment][c] += w;
    });
  }
  const tot = segW.reduce((a, b) => a + b, 0);
  return { dist, share: segW.map(w => w / tot) };
}

// ---------- simulated answers ----------
const SCHEMA = {
  type: "object", additionalProperties: false, required: HELD_OUT.map(it => it.code),
  properties: Object.fromEntries(HELD_OUT.map(it => [it.code, { type: "integer", minimum: 1, maximum: it.options.length }])),
};
const QUESTIONS = HELD_OUT.map(it => `${it.code}: ${it.text}\n  ${it.options.map((o, i) => `${i + 1} = ${o}`).join("; ")}`).join("\n");
const INSTR = `Answer these survey questions as yourself, honestly, the way you really would in a face-to-face interview. Reply with the number of your answer for each code.\n\n${QUESTIONS}`;

function demographicLabel(a: Agent, code: MarketCode) {
  const edu = a.education === "higher" ? "a university degree" : a.education === "middle" ? "secondary education" : "little formal education";
  return `You are a ${a.age}-year-old ${a.sex === "female" ? "woman" : "man"} from ${a.urban === "rural" ? "a rural area" : "a city"}${a.region ? ` in ${a.region.replace(" (incl. ICT)", "")}` : ""}, ${getMarket(code).name}, with ${edu}.`;
}

async function simulate(code: MarketCode, agents: Agent[], method: "grounded" | "chat", usage: Usage, rng: Rng) {
  const out: Record<string, number>[] = [];
  const queue = [...agents];
  const worker = async () => {
    for (let a = queue.shift(); a; a = queue.shift()) {
      const ag = a;
      const system = method === "grounded"
        ? `You are taking part in a survey. Here is who you are, in your own words:\n${groundingText(ag, code)}\nStay fully in character; answer as this person would, not as an AI.`
        : `${demographicLabel(ag, code)} You are taking part in a survey. Answer as this person would, not as an AI.`;
      try {
        const r = await chatJson<Record<string, number>>({
          system, user: INSTR, schemaName: "survey_answers", schema: SCHEMA, maxTokens: 300,
          mock: () => Object.fromEntries(HELD_OUT.map(it => [it.code, 1 + Math.floor(rng.next() * it.options.length)])),
        }, usage);
        out.push({ ...r, __seg: ag.segment });
      } catch (e) { console.warn(method, ag.id, (e as Error).message); }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

function divergence(answers: Record<string, number>[], real: ReturnType<typeof realTargets>) {
  const perItem: Record<string, number> = {};
  let total = 0;
  HELD_OUT.forEach((it, j) => {
    let acc = 0, wsum = 0;
    real.share.forEach((s, seg) => {
      const sim = new Array(nCats(it)).fill(0);
      for (const r of answers) if (r.__seg === seg && r[it.code]) { const c = cat(it, r[it.code]); if (c >= 0) sim[c]++; }
      if (sim.reduce((a, b) => a + b, 0) === 0) return;
      acc += s * jsd(sim, real.dist[j][seg]); wsum += s;
    });
    perItem[it.code] = round(acc / (wsum || 1));
    total += perItem[it.code];
  });
  return { mean: round(total / HELD_OUT.length), perItem };
}
/** Reference answers without an LLM, for the same consumers: uniform random, or draws from the real segment distribution (sampling-noise floor). */
function referenceAnswers(sample: Agent[], real: ReturnType<typeof realTargets>, kind: "random" | "real", rng: Rng) {
  return sample.map(a => {
    const r: Record<string, number> = { __seg: a.segment };
    HELD_OUT.forEach((it, j) => {
      const p = real.dist[j][a.segment], t = p.reduce((x, y) => x + y, 0);
      let c = rng.int(nCats(it));
      if (kind === "real" && t > 0) { let u = rng.next() * t; c = 0; while (c < p.length - 1 && (u -= p[c]) > 0) c++; }
      r[it.code] = it.bins ? it.bins[c][0] : c + 1;
    });
    return r;
  });
}
const round = (v: number) => Math.round(v * 1000) / 1000;

async function main() {
  const mode = llmMode();
  if (mode === "unconfigured") throw new Error("Set OPENROUTER_API_KEY (or SHELFNOTES_MOCK_LLM=1 to check the pipeline).");
  const rows: unknown[] = [], detail: unknown[] = [];
  const usage = emptyUsage();
  for (const code of (process.env.VALIDATE_MARKETS ? process.env.VALIDATE_MARKETS.split(",") : MARKET_CODES) as MarketCode[]) {
    const real = realTargets(code);
    const rng = new Rng(2026);
    const k = getMarket(code).segmentation.k;
    const pool = getAgents(code);
    const sample: Agent[] = [];
    for (let s = 0; s < k; s++) sample.push(...rng.shuffle(pool.filter(a => a.segment === s)).slice(0, PER_SEG));
    const grounded = divergence(await simulate(code, sample, "grounded", usage, rng), real);
    const chat = divergence(await simulate(code, sample, "chat", usage, rng), real);
    const uniform = divergence(referenceAnswers(sample, real, "random", rng), real);
    const floor = divergence(referenceAnswers(sample, real, "real", rng), real);
    const name = getMarket(code).name;
    rows.push(
      { market: name, method: "ShelfNotes grounded agent", jsd: grounded.mean, items: HELD_OUT.length },
      { market: name, method: "Chat persona (demographics only)", jsd: chat.mean, items: HELD_OUT.length },
      { market: name, method: "Random answers (worst case)", jsd: uniform.mean, items: HELD_OUT.length },
      { market: name, method: "Real respondents resampled (best possible at this n)", jsd: floor.mean, items: HELD_OUT.length },
    );
    detail.push({ market: code, per_item: { grounded: grounded.perItem, chat: chat.perItem, uniform: uniform.perItem, floor: floor.perItem }, agents: sample.length });
    console.log(code, { grounded: grounded.mean, chat: chat.mean, uniform: uniform.mean, floor: floor.mean });
  }
  const out = {
    run: new Date().toISOString(), mode, model: llmConfig().model, per_segment: PER_SEG,
    note: `Mean Jensen-Shannon divergence (0 = identical, 1 = disjoint) between simulated and real per-segment answer distributions on ${HELD_OUT.length} held-out WVS items (${HELD_OUT.map(h => h.code).join(", ")}), weighted by segment share. Lower is better. Same sampled consumers for both methods; ${PER_SEG} per segment.${mode === "mock" ? " MOCK RUN: random answers, not a real result." : ""}`,
    rows, detail, cost_usd: usage.cost_usd, calls: usage.calls,
  };
  const dest = mode === "mock" ? path.join(process.env.TMPDIR ?? "/tmp", "validation.mock.json") : path.resolve("src/data/validation.json");
  fs.writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
  console.log("wrote", dest, "calls", usage.calls, "cost", usage.cost_usd);
}
main().catch(e => { console.error(e); process.exit(1); });
