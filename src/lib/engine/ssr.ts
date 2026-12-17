// Semantic Similarity Rating (Maier et al., 2025, "LLMs reproduce human purchase
// intent via semantic similarity elicitation of Likert ratings"). Agents answer in
// free text; each answer is embedded and compared to five anchor statements per
// Likert point. Similarities minus the minimum, normalised, give a probability mass
// over 1..5; we average over three anchor sets to reduce anchor-wording sensitivity.
import { cosine, embed, type Usage } from "./llm";

export type Construct = "purchase_intent" | "appeal" | "believability" | "clarity" | "uniqueness" | "value";

export const CONSTRUCTS: Record<Construct, { label: string; question: string; anchors: string[][] }> = {
  purchase_intent: {
    label: "Purchase intent", question: "How likely would you be to buy it at this price?",
    anchors: [
      ["I would definitely not buy this.", "I probably would not buy this.", "I might or might not buy this.", "I would probably buy this.", "I would definitely buy this."],
      ["There is no chance I'd purchase it.", "I'm unlikely to purchase it.", "I'm unsure whether I'd purchase it.", "I'm fairly likely to purchase it.", "I'm certain I'd purchase it."],
      ["Not for me at all, I'd leave it on the shelf.", "I'd most likely pass on it.", "Maybe, it depends.", "I'd likely pick it up.", "I'd grab it straight away."],
    ],
  },
  appeal: {
    label: "Appeal", question: "How much do you like this pack?",
    anchors: [
      ["I really dislike it.", "I don't like it much.", "It's okay, neither like nor dislike.", "I like it.", "I really love it."],
      ["It's very unappealing.", "It's somewhat unappealing.", "It's neutral to me.", "It's quite appealing.", "It's extremely appealing."],
      ["It puts me off.", "It doesn't attract me.", "It's average.", "It attracts me.", "It immediately draws me in."],
    ],
  },
  believability: {
    label: "Believability", question: "How believable are its claims?",
    anchors: [
      ["I don't believe it at all.", "I'm doubtful it's true.", "It might be true, I'm not sure.", "I mostly believe it.", "I completely believe it."],
      ["That claim is clearly false or misleading.", "That claim seems exaggerated.", "That claim could go either way.", "That claim seems credible.", "That claim is totally credible."],
      ["Pure marketing, I don't trust it.", "I'm sceptical of it.", "I'd need proof before I trust it.", "I'm inclined to trust it.", "I fully trust it."],
    ],
  },
  clarity: {
    label: "Clarity", question: "How clear is what this product is and offers?",
    anchors: [
      ["I have no idea what this product is.", "It's quite confusing what this is.", "I sort of get what it is.", "It's fairly clear what it is.", "It's immediately obvious what it is and what it offers."],
      ["Very unclear.", "Somewhat unclear.", "Moderately clear.", "Clear.", "Crystal clear."],
      ["I can't tell what it's for.", "I'm not sure what it's for.", "I can guess what it's for.", "I understand what it's for.", "I know exactly what it's for and why I'd want it."],
    ],
  },
  uniqueness: {
    label: "Distinctiveness", question: "How different is it from what's already available?",
    anchors: [
      ["It's exactly like everything else.", "It's mostly the same as others.", "It's a bit different.", "It's quite different from others.", "It's unlike anything else I've seen."],
      ["Totally generic.", "Fairly generic.", "Somewhat distinctive.", "Distinctive.", "Extremely distinctive."],
      ["It would blend into the shelf.", "It wouldn't stand out much.", "It stands out a little.", "It stands out.", "It really stands out on the shelf."],
    ],
  },
  value: {
    label: "Value for money", question: "Is it worth the price?",
    anchors: [
      ["It's a total rip-off at this price.", "It's overpriced.", "The price is about fair.", "It's good value.", "It's excellent value for money."],
      ["Far too expensive for what it is.", "A bit too expensive.", "Reasonably priced.", "Worth the price.", "A bargain."],
      ["I'd never pay that.", "I'd hesitate to pay that.", "I could pay that.", "I'd happily pay that.", "I'd pay even more for it."],
    ],
  },
};

export interface Ssr { pmf: number[]; mean: number; top2: number }

let anchorVecs: Record<string, number[][][]> | null = null;

async function anchors(usage: Usage) {
  if (anchorVecs) return anchorVecs;
  const out: Record<string, number[][][]> = {};
  for (const [k, c] of Object.entries(CONSTRUCTS)) {
    out[k] = [];
    for (const set of c.anchors) out[k].push(await embed(set, usage));
  }
  anchorVecs = out;
  return out;
}

export function pmfFromSims(sims: number[], temperature = 1, eps = 1e-3): number[] {
  const mn = Math.min(...sims);
  let p = sims.map(s => s - mn + eps);
  if (temperature !== 1) p = p.map(v => Math.pow(v, 1 / temperature));
  const t = p.reduce((a, b) => a + b, 0);
  return p.map(v => v / t);
}

export function summarise(pmf: number[]): Ssr {
  const mean = pmf.reduce((s, p, i) => s + p * (i + 1), 0);
  return { pmf: pmf.map(v => Math.round(v * 1e4) / 1e4), mean: Math.round(mean * 1000) / 1000, top2: Math.round((pmf[3] + pmf[4]) * 1e4) / 1e4 };
}

/** Score many texts for one construct in a single embedding batch. */
export async function scoreTexts(construct: Construct, texts: string[], usage: Usage, temperature = 1): Promise<Ssr[]> {
  const A = (await anchors(usage))[construct];
  const vecs = await embed(texts.map(t => t?.trim() || "No answer."), usage);
  return vecs.map(v => {
    const pm = [0, 0, 0, 0, 0];
    for (const set of A) {
      const p = pmfFromSims(set.map(a => cosine(v, a)), temperature);
      p.forEach((x, i) => (pm[i] += x / A.length));
    }
    return summarise(pm);
  });
}
