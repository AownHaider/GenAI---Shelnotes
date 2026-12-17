// A10 test set: does the product correctly decide whether a consumer mentioned a claim unprompted?
// Run 1 = the rule used until 17 Dec (embedding similarity >= 0.5 against what they noticed, remembered
// AND their main message). Run 2 = the current rule in analysis.ts (claim words, or similarity >= 0.65,
// on what they noticed and remembered only, and not when they give a different figure). Same real embeddings for both runs.
//   OPENROUTER_API_KEY=... npx tsx scripts/dev/a10-claims.ts > docs/handin/a10-claims.json
import { claimInWords, numbersClash } from "../../src/lib/engine/analysis";
import { cosine, embed } from "../../src/lib/engine/llm";
import { emptyUsage } from "../../src/lib/engine/llm-pure";

type Case = { claim: string; first: string; recall: string[]; main: string; expected: boolean; why: string };
export const CASES: Case[] = [
  { claim: "Anti dandruff", first: "the blue cap and the Head & Shoulders logo", recall: ["blue bottle", "white cap"], main: "A shampoo that gets rid of dandruff", expected: false, why: "Brand association only; dandruff appears only in the takeaway" },
  { claim: "Anti dandruff", first: "big 'Anti-Dandruff' text on the front", recall: [], main: "", expected: true, why: "Names the claim" },
  { claim: "Anti dandruff", first: "blue bottle", recall: ["dandruff control"], main: "", expected: true, why: "Close rewording" },
  { claim: "Anti dandruff", first: "clean fresh scalp with no flakes", recall: ["mint leaves"], main: "", expected: true, why: "Paraphrase without the word dandruff" },
  { claim: "15g protein", first: "the purple wrapper", recall: ["15g protein badge"], main: "", expected: true, why: "Names the claim" },
  { claim: "15g protein", first: "AFTER HOURS text", recall: ["the protein number"], main: "", expected: true, why: "Refers to the protein figure" },
  { claim: "15g protein", first: "AFTER HOURS text", recall: ["chocolate sea salt"], main: "A protein snack for gym goers", expected: false, why: "Protein only in the takeaway, not seen" },
  { claim: "20g protein", first: "protein bar", recall: ["15g protein"], main: "", expected: false, why: "Remembers a different number" },
  { claim: "No added sugar", first: "purple wrapper", recall: ["no added sugar label"], main: "", expected: true, why: "Names the claim" },
  { claim: "No added sugar", first: "purple wrapper", recall: ["sugar free"], main: "", expected: true, why: "Close rewording" },
  { claim: "No added sugar", first: "chocolate bar", recall: ["probably full of sugar"], main: "", expected: false, why: "Says the opposite" },
  { claim: "No added sugar", first: "dark pack", recall: ["didn't see anything about sugar"], main: "", expected: false, why: "Negation" },
  { claim: "Real cocoa", first: "a big cocoa pod picture", recall: [], main: "", expected: false, why: "Saw the picture, not the claim" },
  { claim: "Real mango flavour", first: "big mango picture", recall: ["orange bottle"], main: "", expected: false, why: "Picture, not the claim" },
  { claim: "Real mango flavour", first: "'Real Mango Flavour' in big letters", recall: [], main: "", expected: true, why: "Names the claim" },
  { claim: "Refreshing", first: "cool blue colours", recall: ["ice cubes"], main: "A refreshing cold drink", expected: false, why: "Only in the takeaway" },
  { claim: "Refreshing", first: "the word 'Refreshing'", recall: [], main: "", expected: true, why: "Names the claim" },
  { claim: "Refreshing", first: "looks very refreshing and cold", recall: [], main: "", expected: true, why: "Uses the claim's word" },
  { claim: "Halal certified", first: "green halal logo", recall: [], main: "", expected: true, why: "Names the claim" },
  { claim: "Halal certified", first: "Arabic writing on the back", recall: [], main: "", expected: false, why: "Association only" },
  { claim: "Gentle for daily use", first: "pink bottle", recall: ["mild formula, OK to use every day"], main: "", expected: true, why: "Paraphrase" },
  { claim: "Deep cleaning", first: "the 'Classic Clean' name", recall: [], main: "", expected: false, why: "A variant name that shares a word" },
  { claim: "For normal hair", first: "blue cap", recall: ["for normal hair"], main: "", expected: true, why: "Names the claim" },
  { claim: "No added sugar", first: "", recall: [], main: "", expected: false, why: "Nothing said" },
  { claim: "Lasts 2x longer", first: "big '2X' sign", recall: ["lasts longer"], main: "", expected: true, why: "Names the claim" },
  { claim: "100% real fruit", first: "orange colour", recall: ["fruit picture"], main: "", expected: false, why: "Picture of fruit, not the claim" },
  { claim: "Removes grease in one wipe", first: "yellow bottle", recall: ["cuts grease fast"], main: "", expected: true, why: "Paraphrase" },
  { claim: "Source of vitamin C", first: "'Vitamin C' badge", recall: [], main: "", expected: true, why: "Names the claim" },
];

async function main() {
  const usage = emptyUsage();
  const out = [];
  for (const c of CASES) {
    const seen = [c.first, ...c.recall].filter(Boolean);
    const [cv] = await embed([c.claim], usage);
    const sv = seen.length ? await embed(seen, usage) : [];
    const [mv] = c.main ? await embed([c.main], usage) : [null];
    const simsSeen = sv.map(v => cosine(v, cv));
    const simMain = mv ? cosine(mv, cv) : 0;
    const best1 = Math.max(0, simMain, ...simsSeen);
    const run1 = best1 >= 0.5;
    const words = seen.some(t => claimInWords(c.claim, t));
    const best2 = Math.max(0, ...simsSeen);
    const run2 = seen.some((t, k) => !numbersClash(c.claim, t) && (claimInWords(c.claim, t) || simsSeen[k] >= 0.65));
    out.push({ ...c, run1, best1: Math.round(best1 * 100) / 100, run2, best2: Math.round(best2 * 100) / 100, words });
  }
  console.log(JSON.stringify({ cases: out, cost_usd: usage.cost_usd }, null, 1));
}
main();
