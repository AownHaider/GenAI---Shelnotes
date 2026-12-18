// Scores raw agent interviews with SSR + embeddings and aggregates them into the
// results: KPI cards with CIs, claim funnel, segment heatmap, drivers, ladders,
// verbatim themes, forced choice, design comparison and a rule-based verdict.
import type { Agent, MarketPack } from "./markets";
import { pcaPoint } from "./market-math";
import { CATEGORIES, VALUES } from "./categories";
import type { AgentResponse, StudyConfig } from "./protocol";
import { CONSTRUCTS, scoreTexts, type Construct, type Ssr } from "./ssr";
import { cosine, embed, type Usage } from "./llm";
import { bootMean, drivers, kmeans, kmeansStability, mean, permutationTest, sd, silhouette, wilson } from "./stats";

export interface ScoredResponse {
  agent_id: string; design_id: string; segment: number; mode: "glance" | "considered";
  ssr: Record<Construct, Ssr>;
  claims: { claim_id: string; noticed: number; unaided: number; unaided_first?: number; understood: number; believe: Ssr }[];
  message_match: number; // cosine(main message, intended message)
  message_hit: 0 | 1;     // takeaway is closer to the intended message than to any other category message
  took_away: string;      // "intended", a category benefit id, or "unclear"
  choice: string | null;
}

// cluster: an answer joins a group above this similarity; merge: groups whose centres are this close become one.
const MATCH = { claim: 0.65, message_floor: 0.3, understood: 0.55, cluster: 0.72, merge: 0.8 };

// A claim counts as mentioned unprompted when the consumer's own words contain it (most of its words, or
// its most specific word), or say the same thing closely enough (embedding similarity >= MATCH.claim).
// 0.65 keeps paraphrases ("dandruff control" for "Anti dandruff", 0.77) but not brand associations
// ("Head & Shoulders logo" for "Anti dandruff", 0.53), which a looser cut-off counted as recall.
const STOP = new Set(["the", "and", "with", "for", "from", "your", "our", "you", "per", "real", "more", "less", "no", "all", "new", "of", "a", "an", "in", "on", "to", "is", "it"]);
const words = (t: string) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
const claimWords = (text: string) => words(text).filter(w => w.length > 2 && !STOP.has(w));
const sameWord = (a: string, b: string) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5))));
// A claim with a figure ("20g protein") does not count when the consumer gives a different figure ("15g protein").
export function numbersClash(claim: string, text: string) {
  const num = (t: string): string[] => t.match(/\d+(\.\d+)?/g) ?? [];
  const c = num(claim), t = num(text);
  return c.length > 0 && t.length > 0 && !c.some(n => t.includes(n));
}
export function claimInWords(claim: string, text: string) {
  const cw = claimWords(claim), ws = words(text);
  if (!cw.length || !ws.length) return false;
  if (numbersClash(claim, text)) return false;
  const hits = cw.filter(w => ws.some(x => sameWord(w, x))).length;
  const key = [...cw].sort((a, b) => b.length - a.length)[0];
  return hits >= Math.max(1, Math.ceil(cw.length * 0.6)) || (key.length >= 5 && ws.some(x => sameWord(key, x)));
}

/**
 * Is a category benefit ("High protein or filling") one of the points of the intended message? Each part of
 * the label ("high protein", "filling") is checked against the message with the same word rule as claims.
 * Such a benefit is shown as "part of your message": a consumer who took away only that point got part of it.
 */
const GENERIC = new Set(["good", "feel", "feels", "work", "works", "visible", "results", "makes", "very", "great"]);
export function partOfMessage(benefitLabel: string, intended: string) {
  const ws = words(intended);
  // A benefit word matches a message word with the same stem: the claim rule, or the same first four letters ("tastes", "tasty").
  const same = (w: string, x: string) => sameWord(w, x) || (w.length >= 4 && x.length >= 4 && w.slice(0, 4) === x.slice(0, 4));
  return benefitLabel.split(/\s+or\s+|\s*\/\s*|,\s*|\s+and\s+/i).some(ph =>
    claimWords(ph).filter(w => w.length >= 4 && !GENERIC.has(w)).some(w => ws.some(x => same(w, x))));
}

export async function scoreResponses(cfg: StudyConfig, agents: Map<string, Agent>, responses: AgentResponse[], usage: Usage): Promise<ScoredResponse[]> {
  const ok = responses.filter(r => !r.error && r.unaided && r.aided);
  const field: Record<Exclude<Construct, "believability">, (r: AgentResponse) => string> = {
    purchase_intent: r => r.unaided.purchase_text, appeal: r => r.unaided.appeal_text, clarity: r => r.unaided.clarity_text,
    uniqueness: r => r.unaided.uniqueness_text, value: r => r.unaided.value_text,
  };
  const ssr: Record<string, Ssr[]> = {};
  for (const [k, f] of Object.entries(field)) ssr[k] = await scoreTexts(k as Construct, ok.map(f), usage);
  // believability per claim
  const beliefTexts = ok.flatMap(r => cfg.claims.map(c => r.aided.claims.find(x => x.claim_id === c.id)?.belief_text ?? ""));
  const beliefs = await scoreTexts("believability", beliefTexts, usage);
  ssr.believability = ok.map((_, i) => {
    const xs = beliefs.slice(i * cfg.claims.length, (i + 1) * cfg.claims.length);
    const pmf = [0, 1, 2, 3, 4].map(j => mean(xs.map(x => x.pmf[j])));
    return { pmf, mean: mean(xs.map(x => x.mean)), top2: mean(xs.map(x => x.top2)) };
  });
  // message match + unaided claim recall + understanding (embedding similarity)
  const claimVecs = await embed(cfg.claims.map(c => c.text), usage);
  const [intended] = await embed([cfg.intended_message], usage);
  // Message takeaway is judged relatively: is the consumer's own main message closer to the intended
  // message than to the other things a pack in this category typically says? A raw cosine cut-off
  // depends on the embedding model and on wording length; a nearest-message test does not.
  const benefitsList = CATEGORIES[cfg.category].benefits;
  const distractVecs = await embed(benefitsList.map(b => `The main point is: ${b.label.toLowerCase()}`), usage);
  const mainVecs = await embed(ok.map(r => r.unaided.main_message || "nothing"), usage);
  const recallTexts = ok.map(r => [r.unaided.first_noticed, ...(r.unaided.recall ?? [])].filter(Boolean).slice(0, 6));
  const recallVecs = await embed(recallTexts.flat().length ? recallTexts.flat() : ["nothing"], usage);
  const underVecs = await embed(ok.flatMap(r => cfg.claims.map(c => r.aided.claims.find(x => x.claim_id === c.id)?.understood_as || "no idea")), usage);
  let cursor = 0;
  return ok.map((r, i) => {
    const rv = recallVecs.slice(cursor, cursor + recallTexts[i].length);
    cursor += recallTexts[i].length;
    return {
      agent_id: r.agent_id, design_id: r.design_id, segment: agents.get(r.agent_id)?.segment ?? -1, mode: r.depth.mode,
      ssr: Object.fromEntries(Object.keys(CONSTRUCTS).map(k => [k, ssr[k][i]])) as Record<Construct, Ssr>,
      claims: cfg.claims.map((c, j) => {
        const a = r.aided.claims.find(x => x.claim_id === c.id);
        // What they saw (first noticed + remembered), not their main message: that is measured as the takeaway.
        const texts = recallTexts[i], first = r.unaided.first_noticed ? 0 : -1;
        const hit = (k: number) => !numbersClash(c.text, texts[k]) && (claimInWords(c.text, texts[k]) || cosine(rv[k], claimVecs[j]) >= MATCH.claim);
        const unaided = texts.some((_, k) => hit(k));
        return {
          claim_id: c.id,
          noticed: a?.noticed === "yes" ? 1 : a?.noticed === "unsure" ? 0.5 : 0,
          unaided: unaided ? 1 : 0,
          unaided_first: first === 0 && hit(0) ? 1 : 0,
          understood: cosine(underVecs[i * cfg.claims.length + j], claimVecs[j]) >= MATCH.understood ? 1 : 0,
          believe: beliefs[i * cfg.claims.length + j],
        };
      }),
      message_match: Math.round(cosine(mainVecs[i], intended) * 1000) / 1000,
      ...takeaway(mainVecs[i], intended, distractVecs, benefitsList.map(b => b.id), r.unaided.main_message),
      choice: r.aided.choice?.design_id ?? null,
    };
  });
}

function takeaway(v: number[], intended: number[], distract: number[][], ids: string[], text: string): { message_hit: 0 | 1; took_away: string } {
  if (!text || /^(not sure|nothing|no idea|i don'?t know)/i.test(text.trim())) return { message_hit: 0, took_away: "unclear" };
  const ci = cosine(v, intended);
  const ds = distract.map(d => cosine(v, d));
  const j = ds.indexOf(Math.max(...ds));
  if (ci >= MATCH.message_floor && ci >= ds[j]) return { message_hit: 1, took_away: "intended" };
  return { message_hit: 0, took_away: ds[j] >= MATCH.message_floor ? ids[j] : "unclear" };
}

/**
 * Category need-states (Haley's benefit segmentation), computed per study from the benefit-importance
 * answers. Ratings are centred within each consumer first, so a need-state reflects what matters MORE
 * to them, not how generously they use the scale. k = 2..4 chosen by silhouette; every state >= 10%.
 */
function needStates(cfg: StudyConfig, market: MarketPack, agents: Map<string, Agent>, responses: AgentResponse[], scored: ScoredResponse[], seed: number) {
  const ben = CATEGORIES[cfg.category].benefits;
  const rows = responses.filter(r => r.aided?.benefit_importance && ben.every(b => Number.isFinite(r.aided.benefit_importance[b.id])));
  if (rows.length < 30) return null;
  const raw = rows.map(r => ben.map(b => r.aided.benefit_importance[b.id]));
  const X = raw.map(v => { const m = mean(v), s = sd(v) || 1; return v.map(x => (x - m) / s); });
  // Bootstrap stability decides, as for the value segments: of the 2 to 4 group solutions in which every
  // group is at least 10% of consumers, take the one that comes back most consistently when consumers
  // are resampled (adjusted Rand, target >= 0.7). "Largest stable" over-splits: 3 true groups also give a
  // stable-looking 4. If nothing reaches 0.7 there is no clear structure: use 2 broad groups, flagged as rough.
  // Silhouette is reported, not used to choose.
  type Fit = { k: number; labels: number[]; centres: number[][]; sil: number; ari: number };
  const fits: Fit[] = [];
  for (let k = 2; k <= 4; k++) {
    const km = kmeans(X, k, seed + k);
    const sizes = Array.from({ length: k }, (_, j) => km.labels.filter(l => l === j).length / X.length);
    if (Math.min(...sizes) < 0.1) continue;
    fits.push({ k, labels: km.labels, centres: km.centres, sil: silhouette(X, km.labels), ari: kmeansStability(X, k, km.labels, seed + 50 + k) });
  }
  if (!fits.length) return null;
  const stable = fits.filter(f => f.ari >= 0.7);
  const pick = stable.length ? [...stable].sort((a, b) => b.ari - a.ari)[0] : fits[0];
  const scoredBy = new Map(scored.map(s => [s.agent_id + "|" + s.design_id, s]));
  // Most people rank the same few benefits on top (taste, value), so groups are named by what sets them
  // apart: the benefits they rate higher than the average consumer in this study does.
  const avg = ben.map((_, b) => mean(X.map(x => x[b])));
  const short = (b: number) => ben[b].label.split(/ \/ | or | and /)[0];
  const states = pick.centres.map((c, j) => {
    const idx = rows.map((_, i) => i).filter(i => pick!.labels[i] === j);
    const order = c.map((v, b) => [v, b] as const).sort((a, b) => b[0] - a[0]);
    const top = order.slice(0, 2).map(([, b]) => ben[b].label.split(/ \/ | or /)[0]);
    const low = order.slice(-2).map(([, b]) => ben[b].label.split(/ \/ | or /)[0]);
    const apart = c.map((v, b) => [v - avg[b], b] as const).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, b]) => short(b));
    const sc = idx.map(i => scoredBy.get(rows[i].agent_id + "|" + rows[i].design_id)).filter(Boolean) as ScoredResponse[];
    return {
      id: j, name: `${apart[0]} & ${apart[1][0].toLowerCase() + apart[1].slice(1)} focused`, stands_out: apart, share: Math.round((idx.length / rows.length) * 1000) / 1000, n: idx.length,
      agent_ids: [...new Set(idx.map(i => rows[i].agent_id))], // lets "Ask your market" question one need-state
      centre: c.map(v => Math.round(v * 1000) / 1000), // in rescaled (ipsatized) units: real shoppers are matched to the nearest
      cares_most: top, cares_least: low,
      profile: ben.map((b, bi) => ({ id: b.id, label: b.label, mean: Math.round(mean(idx.map(i => raw[i][bi])) * 100) / 100 })),
      purchase_intent: sc.length ? Math.round(mean(sc.map(s => s.ssr.purchase_intent.mean)) * 100) / 100 : null,
      purchase_top2: sc.length ? Math.round(mean(sc.map(s => s.ssr.purchase_intent.top2)) * 1000) / 1000 : null,
      message_hit: sc.length ? Math.round(mean(sc.map(s => s.message_hit)) * 1000) / 1000 : null,
      by_design: cfg.designs.map(d => { const ds = sc.filter(s => s.design_id === d.id); return { design_id: d.id, n: ds.length, purchase_intent: ds.length ? Math.round(mean(ds.map(s => s.ssr.purchase_intent.mean)) * 100) / 100 : null }; }),
      value_segments: market.segments.map((_, si) => Math.round((idx.filter(i => agents.get(rows[i].agent_id)?.segment === si).length / (idx.length || 1)) * 1000) / 1000),
    };
  }).sort((a, b) => b.share - a.share);
  return { k: pick.k, silhouette: Math.round(pick.sil * 1000) / 1000, stability: Math.round(pick.ari * 1000) / 1000, stable: pick.ari >= 0.7,
    tried: fits.map(f => ({ k: f.k, stability: Math.round(f.ari * 1000) / 1000, silhouette: Math.round(f.sil * 1000) / 1000 })),
    n: rows.length, benefits: ben.map(b => b.id), states };
}

function kpis(rows: ScoredResponse[], seed: number) {
  const out: Record<string, { mean: ReturnType<typeof bootMean>; top2: ReturnType<typeof bootMean> }> = {};
  for (const k of Object.keys(CONSTRUCTS)) {
    out[k] = { mean: bootMean(rows.map(r => r.ssr[k as Construct].mean), seed), top2: bootMean(rows.map(r => r.ssr[k as Construct].top2), seed + 1) };
  }
  return out;
}

async function themes(texts: { text: string; agent_id: string }[], usage: Usage, max = 6) {
  const clean = texts.filter(t => t.text && !/^(nothing|none|no|n\/a|-)\.?$/i.test(t.text.trim()));
  if (!clean.length) return [];
  const vecs = await embed(clean.map(t => t.text), usage);
  const clusters: { centre: number[]; members: number[] }[] = [];
  vecs.forEach((v, i) => {
    let best = -1, bs = MATCH.cluster;
    clusters.forEach((c, j) => { const s = cosine(v, c.centre); if (s > bs) { bs = s; best = j; } });
    if (best < 0) clusters.push({ centre: v, members: [i] });
    else {
      const c = clusters[best];
      c.members.push(i);
      c.centre = c.centre.map((x, d) => x + (v[d] - x) / c.members.length);
    }
  });
  // Second pass: rewordings of one idea ("red and black pack", "red/black design") can start separate groups.
  for (let merged = true; merged;) {
    merged = false;
    for (let a = 0; a < clusters.length && !merged; a++) for (let b = a + 1; b < clusters.length && !merged; b++) {
      if (cosine(clusters[a].centre, clusters[b].centre) < MATCH.merge) continue;
      const A = clusters[a], B = clusters[b], n = A.members.length + B.members.length;
      A.centre = A.centre.map((x, d) => (x * A.members.length + B.centre[d] * B.members.length) / n);
      A.members.push(...B.members); clusters.splice(b, 1); merged = true;
    }
  }
  return clusters.sort((a, b) => b.members.length - a.members.length).slice(0, max).map(c => {
    const central = c.members.reduce((b, m) => (cosine(vecs[m], c.centre) > cosine(vecs[b], c.centre) ? m : b), c.members[0]);
    return { label: clean[central].text, count: c.members.length, share: Math.round((c.members.length / clean.length) * 1000) / 1000,
      quotes: c.members.slice(0, 4).map(m => clean[m]) };
  });
}

// Pack elements: which parts of the pack each consumer mentions, coded with a fixed word list so the
// result is transparent and repeatable. Open answers about one pack often agree on the single most
// visible thing; coding by element shows what else registered and whether any claim was seen unprompted.
export function packElements(cfg: StudyConfig, raws: AgentResponse[], rows: ScoredResponse[] = []) {
  const inClaims = new Set(cfg.claims.flatMap(c => words(c.text)));
  // product name words that are also claim words ("mango" in "Mango Juice" and "Real mango") say nothing about the name
  const nameWords = words(cfg.product_name).filter(w => w.length > 2 && !STOP.has(w) && !inClaims.has(w));
  const ELEMENTS: { id: string; label: string; test: (t: string, ws: string[]) => boolean }[] = [
    { id: "colour", label: "Colour", test: t => /\b(colou?rs?|colou?rful|bright|vivid|vibrant|neon|pastel|red|orange|yellow|green|blue|purple|pink|black|white|gold(en)?|silver|brown|teal|turquoise|maroon|beige|grey|gray)\b/i.test(t) },
    { id: "name", label: "Brand or product name", test: (t, ws) => /\b(brand|logo|name|wordmark)\b/i.test(t) || /['"‘“][^'"’”]{2,40}['"’”]/.test(t) || (nameWords.length > 0 && nameWords.some(w => ws.includes(w))) },
    { id: "picture", label: "Picture or illustration", test: t => /\b(pictures?|images?|photos?|illustrations?|drawings?|graphics?|icons?|characters?|mascots?|splash(es)?|fruits?|artwork|patterns?|visuals?)\b/i.test(t) },
    { id: "words", label: "Headline or label text", test: t => /\b(text|headline|font|letters?|lettering|writing|words?|tagline|slogan|labels?)\b/i.test(t) },
    { id: "shape", label: "Shape, size or material", test: t => /\b(shapes?|shaped|sizes?|tall|slim|sleek|curv\w*|caps?|lids?|transparent|clear|glossy|matte|shiny|metallic|foil|wrapper|pouch|cans?|carton|jars?)\b/i.test(t) },
    { id: "price", label: "Price or offer", test: t => /\b(price|offer|discount|deal|sale|cheap|free)\b|%/i.test(t) },
  ];
  const ok = raws.filter(r => r.unaided);
  const firsts = ok.map(r => r.unaided.first_noticed || "");
  const recalls = ok.map(r => [r.unaided.first_noticed, ...(r.unaided.recall ?? [])].filter(Boolean).join(" ; "));
  const share = (xs: boolean[]) => (xs.length ? Math.round((xs.filter(Boolean).length / xs.length) * 1000) / 1000 : 0);
  // Claims use the same per-consumer result as the claim funnel, so the two always agree.
  const byAgent = new Map(rows.map(s => [s.agent_id, s]));
  const code = (t: string, r: AgentResponse, first: boolean) => {
    const ws = words(t), s = byAgent.get(r.agent_id);
    return { el: ELEMENTS.map(e => e.test(t, ws)), cl: cfg.claims.map((c, j) => s ? !!(first ? s.claims[j]?.unaided_first : s.claims[j]?.unaided) : claimInWords(c.text, t)) };
  };
  const F = firsts.map((t, k) => code(t, ok[k], true)), R = recalls.map((t, k) => code(t, ok[k], false));
  return {
    n: ok.length,
    elements: ELEMENTS.map((e, i) => ({ id: e.id, label: e.label, first: share(F.map(x => x.el[i])), recall: share(R.map(x => x.el[i])),
      example: firsts.find((t, k) => F[k].el[i]) ?? null })),
    claims: cfg.claims.map((c, j) => ({ claim_id: c.id, text: c.text, first: share(F.map(x => x.cl[j])), recall: share(R.map(x => x.cl[j])) })),
    any_claim_first: share(F.map(x => x.cl.some(Boolean))),
    nothing_coded: share(F.map(x => !x.el.some(Boolean) && !x.cl.some(Boolean))),
  };
}

export async function analyse(cfg: StudyConfig, market: MarketPack, agents: Map<string, Agent>, responses: AgentResponse[], scored: ScoredResponse[], usage: Usage, seed: number) {
  const segNames = market.segments.map(s => s.name ?? s.id);
  const cat = CATEGORIES[cfg.category];
  const parts = new Set(cat.benefits.filter(b => partOfMessage(b.label, cfg.intended_message)).map(b => b.id));
  const respBy = new Map(responses.map(r => [r.agent_id + "|" + r.design_id, r]));
  const designs = [];
  for (const d of cfg.designs) {
    const rows = scored.filter(s => s.design_id === d.id);
    const raws = rows.map(r => respBy.get(r.agent_id + "|" + r.design_id)!).filter(Boolean);
    const claims = cfg.claims.map(c => {
      const cs = rows.map(r => r.claims.find(x => x.claim_id === c.id)!).filter(Boolean);
      // Awareness funnel rule: whoever named the claim unprompted also noticed it, so the prompted figure counts
      // them too and can never be lower than the unprompted one. Understanding is then judged among all of them.
      const seen = (x: (typeof cs)[number]) => x.noticed === 1 || x.unaided === 1;
      return {
        claim_id: c.id, text: c.text,
        unaided: wilson(cs.filter(x => x.unaided).length, cs.length),
        noticed: wilson(cs.filter(seen).length, cs.length),
        understood: wilson(cs.filter(x => seen(x) && x.understood).length, cs.length),
        believed: bootMean(cs.map(x => x.believe.top2), seed + 11),
        misreadings: raws.map(r => ({ agent_id: r.agent_id, text: r.aided.claims.find(x => x.claim_id === c.id)?.understood_as ?? "" }))
          .filter((m, i) => cs[i] && !cs[i].understood && m.text).slice(0, 5),
      };
    });
    const bySeg = market.segments.map((_, si) => {
      const sr = rows.filter(r => r.segment === si);
      return {
        segment: si, name: segNames[si], n: sr.length,
        ...Object.fromEntries(Object.keys(CONSTRUCTS).map(k => [k, sr.length ? Math.round(mean(sr.map(r => r.ssr[k as Construct].mean)) * 100) / 100 : null])),
        purchase_top2: sr.length ? Math.round(mean(sr.map(r => r.ssr.purchase_intent.top2)) * 1000) / 1000 : null,
        message_match: sr.length ? Math.round(mean(sr.map(r => r.message_match)) * 1000) / 1000 : null,
        message_hit: sr.length ? Math.round(mean(sr.map(r => r.message_hit)) * 1000) / 1000 : null,
      };
    });
    const drv = drivers(["appeal", "clarity", "believability", "uniqueness", "value"],
      rows.map(r => [r.ssr.appeal.mean, r.ssr.clarity.mean, r.ssr.believability.mean, r.ssr.uniqueness.mean, r.ssr.value.mean]),
      rows.map(r => r.ssr.purchase_intent.mean), seed + 5);
    const ladderCounts = VALUES.map(v => ({ value_id: v.id, label: v.label, count: raws.filter(r => r.aided.ladder?.value_id === v.id).length }))
      .filter(v => v.count > 0).sort((a, b) => b.count - a.count);
    const chains = await themes(raws.map(r => ({ text: `${r.aided.ladder?.attribute} → ${r.aided.ladder?.consequence} → ${VALUES.find(v => v.id === r.aided.ladder?.value_id)?.label ?? ""}`, agent_id: r.agent_id })), usage, 6);
    designs.push({
      design_id: d.id, label: d.label, n: rows.length,
      depth: { glance: rows.filter(r => r.mode === "glance").length, considered: rows.filter(r => r.mode === "considered").length },
      kpis: kpis(rows, seed),
      message_match: {
        mean: bootMean(rows.map(r => r.message_match), seed + 3), matched: wilson(rows.filter(r => r.message_hit).length, rows.length),
        // Took away only one point of the intended message (a benefit that is part of it), not the whole message.
        partial: wilson(rows.filter(r => parts.has(r.took_away)).length, rows.length),
        took_away: [{ id: "intended", label: "Your intended message" }, ...cat.benefits, { id: "unclear", label: "Nothing clear" }]
          .map(b => ({ id: b.id, label: b.label, part_of_message: parts.has(b.id), share: rows.length ? Math.round((rows.filter(r => r.took_away === b.id).length / rows.length) * 1000) / 1000 : 0 }))
          .filter(b => b.share > 0).sort((a, b) => b.share - a.share),
      },
      claims, segments: bySeg, drivers: drv,
      ladders: { values: ladderCounts, chains },
      themes: {
        likes: await themes(raws.map(r => ({ text: r.unaided.likes, agent_id: r.agent_id })), usage),
        dislikes: await themes(raws.map(r => ({ text: r.unaided.dislikes, agent_id: r.agent_id })), usage),
        confusions: await themes(raws.map(r => ({ text: r.unaided.confusions, agent_id: r.agent_id })), usage),
        takeaways: await themes(raws.map(r => ({ text: r.unaided.main_message, agent_id: r.agent_id })), usage),
        first_noticed: await themes(raws.map(r => ({ text: r.unaided.first_noticed, agent_id: r.agent_id })), usage, 5),
      },
      pack_elements: packElements(cfg, raws, rows),
      by_depth: (["glance", "considered"] as const).map(m => {
        const dr = rows.filter(r => r.mode === m);
        return { mode: m, n: dr.length, purchase: dr.length ? Math.round(mean(dr.map(r => r.ssr.purchase_intent.mean)) * 100) / 100 : null,
          clarity: dr.length ? Math.round(mean(dr.map(r => r.ssr.clarity.mean)) * 100) / 100 : null,
          message_match: dr.length ? Math.round(mean(dr.map(r => r.message_match)) * 1000) / 1000 : null,
          message_hit: dr.length ? Math.round(mean(dr.map(r => r.message_hit)) * 1000) / 1000 : null };
      }),
    });
  }
  // benefit importance by segment (Haley): from aided answers
  const benefits = cat.benefits.map(b => ({
    id: b.id, label: b.label,
    overall: Math.round(mean(responses.filter(r => r.aided).map(r => r.aided.benefit_importance?.[b.id] ?? NaN).filter(Number.isFinite)) * 100) / 100,
    by_segment: market.segments.map((_, si) => {
      const xs = responses.filter(r => r.aided && agents.get(r.agent_id)?.segment === si).map(r => r.aided.benefit_importance?.[b.id] ?? NaN).filter(Number.isFinite);
      return xs.length ? Math.round(mean(xs) * 100) / 100 : null;
    }),
  }));
  // forced choice + design comparison
  let choice: { overall: { design_id: string; label: string; share: ReturnType<typeof wilson> }[]; by_segment: { segment: number; name: string; n: number; shares: (number | null)[] }[];
    reasons?: { design_id: string; themes: Awaited<ReturnType<typeof themes>> }[] } | null = null;
  let comparison: unknown = null;
  if (cfg.designs.length > 1) {
    const picks = scored.filter(s => s.choice);
    choice = {
      overall: cfg.designs.map(d => ({ design_id: d.id, label: d.label, share: wilson(picks.filter(p => p.choice === d.id).length, picks.length) })),
      by_segment: market.segments.map((_, si) => {
        const sp = picks.filter(p => p.segment === si);
        return { segment: si, name: segNames[si], n: sp.length, shares: cfg.designs.map(d => sp.length ? Math.round((sp.filter(p => p.choice === d.id).length / sp.length) * 1000) / 1000 : null) };
      }),
    };
    // Competitor study: why consumers chose each pack, in their own words, grouped into themes.
    if (cfg.designs.some(d => d.competitor)) {
      choice.reasons = [];
      for (const d of cfg.designs) choice.reasons.push({ design_id: d.id, themes: await themes(responses.filter(r => r.aided?.choice?.design_id === d.id && r.aided.choice.reason).map(r => ({ text: r.aided.choice!.reason, agent_id: r.agent_id })), usage, 4) });
    }
    const [a, b] = cfg.designs;
    comparison = cfg.designs.slice(1).map(o => ({
      a: a.id, b: o.id,
      purchase: permutationTest(scored.filter(s => s.design_id === a.id).map(s => s.ssr.purchase_intent.mean), scored.filter(s => s.design_id === o.id).map(s => s.ssr.purchase_intent.mean), seed + 21),
      appeal: permutationTest(scored.filter(s => s.design_id === a.id).map(s => s.ssr.appeal.mean), scored.filter(s => s.design_id === o.id).map(s => s.ssr.appeal.mean), seed + 22),
      message_match: permutationTest(scored.filter(s => s.design_id === a.id).map(s => s.message_match), scored.filter(s => s.design_id === o.id).map(s => s.message_match), seed + 23),
    }));
    void b;
  }
  // where the respondents sit on the market map (PCA of values), with their purchase intent
  const respondent_map = scored.map(s => { const a = agents.get(s.agent_id); const p = a ? pcaPoint(market, a) : null;
    return p && { x: p.x, y: p.y, s: s.segment, d: s.design_id, pi: Math.round(s.ssr.purchase_intent.mean * 100) / 100 }; }).filter(Boolean);
  return { designs, benefits, need_states: needStates(cfg, market, agents, responses, scored, seed + 31), respondent_map, choice, comparison, verdict: verdict(cfg, designs, choice) };
}

type DesignResult = { design_id: string; label: string; kpis: ReturnType<typeof kpis>; claims: { claim_id: string; text: string; noticed: { value: number | null }; understood: { value: number | null }; believed: { value: number | null } }[]; message_match: { matched: { value: number | null } }; segments: { name: string; purchase_top2: number | null; n: number }[]; depth: { glance: number; considered: number }; by_depth: { mode: string; message_hit: number | null }[] };

function verdict(cfg: StudyConfig, designs: DesignResult[], choice: { overall: { design_id: string; label: string; share: { value: number | null; lo?: number | null; hi?: number | null } }[] } | null) {
  const f2 = (v: number | null | undefined) => (v == null ? "n/a" : v.toFixed(2));
  const pct = (v: number | null | undefined) => (v == null ? "n/a" : Math.round(v * 100) + "%");
  const best = choice ? [...choice.overall].sort((a, b) => (b.share.value ?? 0) - (a.share.value ?? 0))[0] : null;
  // No winner is named when the top two shares' 95% ranges overlap: the difference could be chance.
  const second = choice ? [...choice.overall].sort((a, b) => (b.share.value ?? 0) - (a.share.value ?? 0))[1] : null;
  const unclear = !!(best && second && (best.share.lo ?? 0) <= (second.share.hi ?? 1));
  const split = choice ? choice.overall.map(c => `${pct(c.share.value)} chose ${c.label}`).join(", ") : "";
  // The fixes are for the customer's own pack: the winner's, except in a competitor study, where the
  // winner may be the competitor and the advice must still be about the customer's design.
  const own = cfg.designs.find(d => !d.competitor)?.id;
  const lead = (cfg.designs.some(d => d.competitor) ? designs.find(d => d.design_id === own) : designs.find(d => d.design_id === best?.design_id)) ?? designs[0];
  const actions: { title: string; detail: string; metric: string }[] = [];
  const weakNotice = [...lead.claims].sort((a, b) => (a.noticed.value ?? 0) - (b.noticed.value ?? 0))[0];
  if (weakNotice && (weakNotice.noticed.value ?? 0) < 0.5) actions.push({ title: `Make "${weakNotice.text}" easier to see`, detail: `Only ${pct(weakNotice.noticed.value)} of shoppers noticed it. Move it up the visual hierarchy, enlarge it, or turn it into a badge or icon.`, metric: "noticed" });
  const weakBelief = [...lead.claims].sort((a, b) => (a.believed.value ?? 0) - (b.believed.value ?? 0))[0];
  if (weakBelief && (weakBelief.believed.value ?? 1) < 0.5) actions.push({ title: `Back up "${weakBelief.text}" with proof`, detail: `Only ${pct(weakBelief.believed.value)} found it believable. Add a number, certification, ingredient call-out or source next to the claim.`, metric: "believed" });
  const weakUnder = [...lead.claims].sort((a, b) => (a.understood.value ?? 0) - (b.understood.value ?? 0))[0];
  if (weakUnder && (weakUnder.understood.value ?? 1) < 0.4) actions.push({ title: `Reword "${weakUnder.text}"`, detail: `Shoppers who noticed it often read it differently (${pct(weakUnder.understood.value)} understood it as intended). Use plainer words.`, metric: "understood" });
  const glance = lead.by_depth.find(d => d.mode === "glance");
  if (glance && lead.depth.glance > lead.depth.considered && (glance.message_hit ?? 1) < 0.5) actions.push({ title: "Win the glance", detail: `Most shoppers only glance at the packaging (${lead.depth.glance} of ${lead.depth.glance + lead.depth.considered}). At a glance the takeaway drifts from your intended message, so make the single core message larger and simpler.`, metric: "message_match" });
  if ((lead.kpis.value.mean.value ?? 3) < 2.8) actions.push(cfg.price_shown === false
    ? { title: "Make it look worth buying", detail: `Seen without a price, value for money scores ${f2(lead.kpis.value.mean.value)}/5: the packaging does not signal enough quality or quantity. Consider stronger quality cues, a clearer package size or a visible benefit.`, metric: "value" }
    : { title: "Address price perception", detail: `Value for money scores ${f2(lead.kpis.value.mean.value)}/5. Consider a smaller package size, an explicit per-serving price, or stronger quality cues.`, metric: "value" });
  const segs = [...lead.segments].filter(s => s.n >= 5).sort((a, b) => (b.purchase_top2 ?? 0) - (a.purchase_top2 ?? 0));
  return {
    lead_design: lead.design_id,
    headline: own && cfg.designs.some(d => d.competitor) && best
      ? (unclear ? `No clear winner: ${split}. Your pack, ${lead.label}: purchase intent ${f2(lead.kpis.purchase_intent.mean.value)}/5.`
        : `${best.design_id === own ? `Your pack wins against the competition` : `${best.label} wins`}: ${pct(best.share.value)} would choose it. Your pack, ${lead.label}: purchase intent ${f2(lead.kpis.purchase_intent.mean.value)}/5.`)
      : designs.length > 1 && best
      ? (unclear ? `No clear winner: ${split}; purchase intent ${f2(lead.kpis.purchase_intent.mean.value)}/5.`
        : `${best.label} wins: ${pct(best.share.value)} would choose it; purchase intent ${f2(lead.kpis.purchase_intent.mean.value)}/5.`)
      : `Purchase intent ${f2(lead.kpis.purchase_intent.mean.value)}/5: ${pct(lead.kpis.purchase_intent.top2.value)} would probably or definitely buy, and ${pct(lead.message_match.matched.value)} took away your intended message.`,
    strongest_segment: segs[0]?.name ?? null, weakest_segment: segs[segs.length - 1]?.name ?? null,
    actions: actions.slice(0, 3),
  };
}
