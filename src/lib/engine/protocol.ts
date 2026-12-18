// The pack-test interview each synthetic consumer goes through.
// Call 1 (unaided): exposure at the agent's ELM depth -> first notice, unaided
// recall, takeaway, and free-text reactions (scored later by SSR).
// Call 2 (aided): the brand's intended claims -> noticed / understood / believed,
// a means-end ladder, category benefit importance, and forced choice if >1 design.
import type { Agent, MarketCode } from "./markets";
import { locale } from "./locale";
import { CATEGORIES, VALUES, type CategoryId } from "./categories";
import { CHANNELS, groundingText, type Channel, type Depth } from "./persona";
import type { ChatRequest } from "./llm-pure";
import { Rng, hashSeed } from "./rng";

export interface StudyDesign { id: string; label: string; image: string; glance_image?: string; /** a competitor's pack, found or uploaded for a competitor study */ competitor?: boolean }
export interface Claim { id: string; text: string }
export interface StudyConfig {
  market: MarketCode;
  product_name: string;
  category: CategoryId;
  price: number;
  /** false: consumers judge the pack without being told a price; price then only sets how closely they look. */
  price_shown?: boolean;
  currency: string;
  channel: Channel;
  /** Every place shoppers meet the packaging; each consumer is given one of them (depth.channel). */
  channels?: Channel[];
  intended_message: string;
  claims: Claim[];
  designs: StudyDesign[];
  competitors?: string[];
}

export interface UnaidedAnswer {
  first_noticed: string; recall: string[]; what_is_it: string; main_message: string;
  appeal_text: string; clarity_text: string; uniqueness_text: string; value_text: string; purchase_text: string;
  likes: string; dislikes: string; confusions: string;
}
export interface AidedAnswer {
  claims: { claim_id: string; noticed: "yes" | "no" | "unsure"; understood_as: string; belief_text: string }[];
  ladder: { attribute: string; consequence: string; value_id: string; why: string };
  benefit_importance: Record<string, number>;
  choice?: { design_id?: string; option?: string; reason: string } | null;
}
export interface AgentResponse {
  agent_id: string; design_id: string; depth: Depth;
  unaided: UnaidedAnswer; aided: AidedAnswer;
  error?: string;
}

const str = { type: "string" } as const;

function unaidedSchema() {
  return {
    type: "object", additionalProperties: false,
    required: ["first_noticed", "recall", "what_is_it", "main_message", "appeal_text", "clarity_text", "uniqueness_text", "value_text", "purchase_text", "likes", "dislikes", "confusions"],
    properties: {
      first_noticed: str, recall: { type: "array", items: str }, what_is_it: str, main_message: str,
      appeal_text: str, clarity_text: str, uniqueness_text: str, value_text: str, purchase_text: str,
      likes: str, dislikes: str, confusions: str,
    },
  };
}

function aidedSchema(cfg: StudyConfig) {
  const benefits = CATEGORIES[cfg.category].benefits;
  const props: Record<string, unknown> = {
    claims: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["claim_id", "noticed", "understood_as", "belief_text"],
        properties: { claim_id: { type: "string", enum: cfg.claims.map(c => c.id) }, noticed: { type: "string", enum: ["yes", "no", "unsure"] }, understood_as: str, belief_text: str },
      },
    },
    ladder: {
      type: "object", additionalProperties: false, required: ["attribute", "consequence", "value_id", "why"],
      properties: { attribute: str, consequence: str, value_id: { type: "string", enum: VALUES.map(v => v.id) }, why: str },
    },
    benefit_importance: {
      type: "object", additionalProperties: false, required: benefits.map(b => b.id),
      properties: Object.fromEntries(benefits.map(b => [b.id, { type: "integer", minimum: 1, maximum: 5 }])),
    },
  };
  const required = ["claims", "ladder", "benefit_importance"];
  if (cfg.designs.length > 1) {
    props.choice = { type: "object", additionalProperties: false, required: ["option", "reason"],
      properties: { option: { type: "string", enum: ["earlier", ...cfg.designs.slice(1).map((_, i) => `other ${i + 1}`)] }, reason: str } };
    required.push("choice");
  }
  return { type: "object", additionalProperties: false, required, properties: props };
}

function systemPrompt(agent: Agent, cfg: StudyConfig) {
  const cat = CATEGORIES[cfg.category];
  const ctx = cat.context[cfg.market] ?? locale(cfg.market).context;
  return [
    "You are taking part in a consumer research interview as the specific person described below. Answer only as this person would, in their own everyday words.",
    "Stay consistent with their circumstances, values, budget and media habits. Do not be agreeable for the sake of it: real shoppers are often indifferent, distracted, sceptical or put off by price. Never mention being an AI, a persona or a survey respondent.",
    "Keep each free-text answer to one or two short sentences, written the way this person would actually speak. Use plain English even if the person would normally speak another language. When you quote words printed on the pack, use single quotes, never double quotes.",
    "",
    "ABOUT YOU (your own survey answers):",
    groundingText(agent, cfg.market),
    "",
    `SHOPPING CONTEXT (${cat.label}, ${locale(cfg.market).name}):`,
    ...ctx.map(c => "- " + c),
  ].join("\n");
}

function exposureText(cfg: StudyConfig, depth: Depth) {
  const scene = CHANNELS[depth.channel && depth.channel in CHANNELS ? depth.channel : cfg.channel].scene;
  return depth.mode === "glance"
    ? `${scene} You only glance at this pack for about two or three seconds while doing something else. The image you see is what registered in that glance: small details and fine print may not be readable, and you should not invent text you cannot read.`
    : `${scene} This pack catches your attention and you take a closer look at it for ten or fifteen seconds.`;
}

export interface Assignment { agent: Agent; design: StudyDesign; depth: Depth }

export function stage1Request(x: Assignment, cfg: StudyConfig, seed: number): ChatRequest {
  const { agent, design, depth } = x;
  const price = `${cfg.currency} ${cfg.price}`, shown = cfg.price_shown !== false;
  const img = depth.mode === "glance" && design.glance_image ? design.glance_image : design.image;
  const rng = new Rng(hashSeed(agent.id + design.id) ^ seed);
  return {
    system: systemPrompt(agent, cfg),
    user: [
      exposureText(cfg, depth),
      ...(shown ? [`It is sold at ${price}.`] : []),
      "Answer as yourself, in JSON:",
      "first_noticed: the first thing that caught your eye;",
      "recall: up to five things you remember seeing (words, images, colours), only what you actually took in;",
      "what_is_it: what you think this product is and who it is for;",
      "main_message: the main thing this pack is telling you, in your own words;",
      "appeal_text: how you feel about this pack overall;",
      "clarity_text: how clear it is what this product is and what it offers you;",
      // Named competitors anchor the comparison; without them consumers compare with whatever they know.
      `uniqueness_text: how different it seems from other products you know${cfg.competitors?.length ? `, such as ${cfg.competitors.slice(0, 5).join(", ")}` : ""};`,
      shown ? `value_text: what you think of the price of ${price} for this;` : "value_text: whether it looks like good value for money for what it is, and what you would expect to pay;",
      shown ? "purchase_text: whether you would buy it at that price, and why;" : "purchase_text: whether you would buy it, and why;",
      "likes: what you like most (or 'nothing');",
      "dislikes: what puts you off (or 'nothing');",
      "confusions: anything confusing, hard to read or doubtful (or 'nothing').",
    ].join("\n"),
    images: [{ url: img, detail: depth.mode === "glance" ? "low" : "auto" }],
    schemaName: "unaided", schema: unaidedSchema(), seed,
    mock: () => mockUnaided(agent, cfg, design, depth, rng),
  };
}

/** The order a consumer sees the packs in for the forced choice (counterbalanced per consumer). */
export function choiceOrder(agentId: string, cfg: StudyConfig, seed: number) {
  return [...cfg.designs].sort((a, b) => hashSeed(agentId + a.id + seed) - hashSeed(agentId + b.id + seed));
}

/** The other packs a consumer is shown next to the one they rated, in their own counterbalanced order. */
export function choiceOthers(agentId: string, ownId: string, cfg: StudyConfig, seed: number) {
  return choiceOrder(agentId, cfg, seed).filter(d => d.id !== ownId);
}

/** The model answers "earlier" (the pack it rated) or "other k"; store the design that stands for. */
export function choiceDesign(choice: { option?: string; design_id?: string; reason: string } | null | undefined, agentId: string, ownId: string, cfg: StudyConfig, seed: number) {
  if (!choice) return choice ?? null;
  if (choice.option == null) return choice.design_id ? { design_id: choice.design_id, reason: choice.reason } : null;
  if (choice.option === "earlier") return { design_id: ownId, reason: choice.reason };
  const k = Number(/^other (\d+)$/.exec(choice.option)?.[1]);
  const d = k ? choiceOthers(agentId, ownId, cfg, seed)[k - 1] : undefined;
  return d ? { design_id: d.id, reason: choice.reason } : null;
}

export function stage2Request(x: Assignment, cfg: StudyConfig, unaided: UnaidedAnswer, seed: number): ChatRequest {
  const { agent, design, depth } = x;
  const price = `${cfg.currency} ${cfg.price}`;
  const img = depth.mode === "glance" && design.glance_image ? design.glance_image : design.image;
  const rng = new Rng((hashSeed(agent.id + design.id) ^ seed) + 99);
  const cat = CATEGORIES[cfg.category];
  const multi = cfg.designs.length > 1;
  // Counterbalance the choice set: each consumer sees the designs in their own fixed order,
  // so a model's lean towards the first image cannot decide the winner.
  const others = choiceOthers(agent.id, design.id, cfg, seed);
  const comp = cfg.designs.some(x => x.competitor);
  return {
    system: systemPrompt(agent, cfg),
    user: [
      `Earlier you ${depth.mode === "glance" ? "glanced at" : "looked at"} this pack (shown again in the first image, as you saw it). You said its main message was: "${unaided.main_message}".`,
      // A competitor's pack is judged on the same claims: does their pack get these points across?
      design.competitor ? "Here are some claims that products like this make. They may or may not be on this pack:" : "The brand says the pack communicates these claims:",
      ...cfg.claims.map(c => `- ${c.id}: ${c.text}`),
      "For each claim: noticed (did you notice it on the pack when you looked: yes / no / unsure; be honest, if you only glanced you probably missed small text),",
      "understood_as (what the claim means to you, in your words), belief_text (whether you believe it and why, in your words).",
      "ladder: think about the one feature of this product that matters most to you (attribute), what it does for you (consequence), and why that matters in your life (value_id from: " + VALUES.map(v => `${v.id} = ${v.label}`).join("; ") + "), with a short why.",
      "benefit_importance: when you buy " + cat.label.toLowerCase() + ", how important is each of these to you, 1 (not at all) to 5 (extremely): " + cat.benefits.map(b => `${b.id} = ${b.label}`).join("; ") + ".",
      ...(multi ? [`choice: if you had to buy one of these packs, ${cfg.price_shown !== false ? `all at ${price}` : "all at the same price"}, which would it be: the pack you looked at earlier (the first image), or ${others.length === 1 ? 'the other pack (the image labelled "Other pack 1:")' : `one of the other packs (labelled ${others.map((_, k) => `"Other pack ${k + 1}:"`).join(", ")})`}?${comp ? "" : ` (The pack you looked at earlier is "${design.label}"; ${others.map((d, k) => `other pack ${k + 1} is "${d.label}"`).join("; ")}.)`} Answer "earlier" or ${others.map((_, k) => `"other ${k + 1}"`).join(" or ")}, and say why, describing the pack you chose (its colours, brand or claims).`] : []),
    ].join("\n"),
    images: [{ url: img, detail: depth.mode === "glance" ? "low" : "auto", ...(multi ? { label: "The pack you looked at earlier:" } : {}) }, ...(multi ? others.map((d, k) => ({ url: d.image, detail: "low" as const, label: `Other pack ${k + 1}:` })) : [])],
    schemaName: "aided", schema: aidedSchema(cfg), seed: seed + 1,
    mock: () => mockAided(agent, cfg, design, depth, rng, seed),
  };
}

export function sanitizeUnaided(u: UnaidedAnswer): UnaidedAnswer {
  const t = (v: unknown) => (typeof v === "string" ? v.slice(0, 400) : "");
  return { first_noticed: t(u.first_noticed), recall: Array.isArray(u.recall) ? u.recall.map(t).slice(0, 5) : [], what_is_it: t(u.what_is_it),
    main_message: t(u.main_message), appeal_text: t(u.appeal_text), clarity_text: t(u.clarity_text), uniqueness_text: t(u.uniqueness_text),
    value_text: t(u.value_text), purchase_text: t(u.purchase_text), likes: t(u.likes), dislikes: t(u.dislikes), confusions: t(u.confusions) };
}

// ---------------------------------------------------------------------------
// Mock answers: deterministic, trait-driven, for testing without live AI.
// A hidden per-design "quality" makes designs differ; traits move reactions.
// ---------------------------------------------------------------------------
const LV = {
  purchase: ["I would definitely not buy this.", "I probably would not buy this.", "I might or might not buy it.", "I would probably buy this.", "I would definitely buy this."],
  appeal: ["I really dislike it.", "I don't like it much.", "It's okay.", "I like it.", "I really love how it looks."],
  clarity: ["I have no idea what this is.", "It's a bit confusing.", "I sort of get what it is.", "It's fairly clear what it is.", "It's obvious what it is and what it offers."],
  unique: ["It looks like everything else.", "It's mostly the same as others.", "It's a bit different.", "It stands out from others.", "It really stands out on the shelf."],
  value: ["It's a rip-off at this price.", "It's overpriced.", "The price is about fair.", "It's good value.", "It's excellent value for money."],
  believe: ["I don't believe it at all.", "I'm doubtful it's true.", "It might be true, I'm not sure.", "I mostly believe it.", "I completely believe it."],
};

function level(base: number, rng: Rng) {
  return Math.max(0, Math.min(4, Math.round(base + rng.normal() * 0.8)));
}

function mockScores(agent: Agent, cfg: StudyConfig, design: StudyDesign, depth: Depth, rng: Rng) {
  const q = (hashSeed(design.label + design.id) % 100) / 100; // hidden design quality 0-1
  const ix = agent.indices;
  const sec = ix.financial_security ?? 0.5, scep = ix.scepticism ?? 0.5;
  const premium = Math.min(1, cfg.price / locale(cfg.market).price_ref);
  const glance = depth.mode === "glance" ? -0.4 : 0.2;
  return {
    appeal: level(1.6 + 1.6 * q + glance, rng),
    clarity: level(1.8 + 1.2 * q + glance * 1.5, rng),
    unique: level(1.4 + 1.8 * q, rng),
    value: level(2.6 - 2.2 * premium * (1 - sec) + 0.4 * q, rng),
    purchase: level(1.2 + 1.2 * q + 1.4 * sec * (1 - premium) - 0.6 * premium + glance, rng),
    believe: level(3 - 2.2 * scep + 0.5 * q, rng),
  };
}

function mockUnaided(agent: Agent, cfg: StudyConfig, design: StudyDesign, depth: Depth, rng: Rng): UnaidedAnswer {
  const s = mockScores(agent, cfg, design, depth, rng);
  const seen = depth.mode === "glance" ? cfg.claims.slice(0, 1) : cfg.claims.filter(() => rng.next() < 0.6);
  return {
    first_noticed: rng.pick(["the colour", "the brand name", "the big headline", "the picture of the product"]),
    recall: [cfg.product_name, ...seen.map(c => c.text)].slice(0, 5),
    what_is_it: `A ${CATEGORIES[cfg.category].label.toLowerCase().replace(/s$/, "")} product, ${cfg.product_name}.`,
    main_message: seen.length ? seen.map(c => c.text).join(" and ") : "Not sure, I only saw the name.",
    appeal_text: LV.appeal[s.appeal], clarity_text: LV.clarity[s.clarity], uniqueness_text: LV.unique[s.unique],
    value_text: LV.value[s.value], purchase_text: LV.purchase[s.purchase],
    likes: rng.pick(["the colours", "the clean look", "the protein number", "nothing"]),
    dislikes: rng.pick(["the price", "too much text", "small writing", "nothing"]),
    confusions: depth.mode === "glance" ? "I couldn't read the small text." : "nothing",
  };
}

function mockAided(agent: Agent, cfg: StudyConfig, design: StudyDesign, depth: Depth, rng: Rng, seed: number): AidedAnswer {
  const s = mockScores(agent, cfg, design, depth, rng);
  const cat = CATEGORIES[cfg.category];
  const val = rng.pick([...VALUES]);
  return {
    claims: cfg.claims.map((c, i) => ({
      claim_id: c.id,
      noticed: rng.next() < (depth.mode === "glance" ? 0.55 - i * 0.12 : 0.85 - i * 0.1) ? "yes" : rng.next() < 0.5 ? "no" : "unsure",
      understood_as: c.text,
      belief_text: LV.believe[Math.max(0, Math.min(4, s.believe + (i > 1 ? -1 : 0)))],
    })),
    ladder: { attribute: rng.pick(["protein", "low sugar", "natural ingredients", "the price", "the brand"]), consequence: rng.pick(["keeps me full", "gives me energy", "saves money", "feels healthier"]), value_id: val.id, why: val.label },
    benefit_importance: mockBenefits(agent, cat.benefits.map(b => b.id), rng),
    ...(cfg.designs.length > 1 ? { choice: { option: ((w: string) => (w === design.id ? "earlier" : `other ${choiceOthers(agent.id, design.id, cfg, seed).findIndex(o => o.id === w) + 1}`))([...cfg.designs].sort((a, b) => (hashSeed(b.label + b.id) % 100) / 100 + rng.normal() * 0.35 - ((hashSeed(a.label + a.id) % 100) / 100 + rng.normal() * 0.35))[0].id), reason: "It looks better to me and the message is clearer." } } : {}),
  };
}

/** Demo-mode benefit ratings with some structure: tied to the consumer's indices plus a latent need. */
function mockBenefits(agent: Agent, ids: string[], rng: Rng): Record<string, number> {
  const ix = agent.indices;
  const tilt: Record<string, number> = {
    price: 1.6 * (0.5 - (ix.financial_security ?? 0.5)) + 0.8 * ((ix.economic_anxiety ?? 0.5) - 0.5),
    health: 1.2 * ((ix.science_optimism ?? 0.5) - 0.5) + (agent.education === "higher" ? 0.4 : 0),
    natural: 1.0 * ((ix.postmaterialism ?? 0.5) - 0.5), low_sugar: agent.education === "higher" ? 0.5 : -0.2,
    halal_safe: 1.6 * ((ix.religiosity ?? 0.5) - 0.5), trust: 0.8 * ((ix.scepticism ?? 0.5) - 0.5),
    taste: 0.3, convenient: (ix.digital ?? 0.5) - 0.4, protein: 0,
  };
  const groups = [["taste", "price", "social", "scent"], ["health", "natural", "low_sugar", "gentle", "eco"], ["protein", "energy", "convenient", "effective", "quality"]];
  const need = groups[hashSeed(agent.id) % 3];
  return Object.fromEntries(ids.map(id => [id, Math.max(1, Math.min(5, Math.round(3 + (tilt[id] ?? 0) + (need.includes(id) ? 1.3 : -0.2) + rng.normal() * 0.7)))]));
}
