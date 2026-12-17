// Guardrails (B14): checks on text that customers and shoppers type, before it reaches the model.
// Pure functions with no I/O, so the same checks run on the website and inside the n8n Code nodes.
//
// Three outcomes for a follow-up question:
//   refuse  clear misuse (tries to change the consumers' role or read the instructions, asks for
//           personal data, abuse or hate, help to deceive). Not sent to the model; a plain message.
//   unsure  sent, but marked when most consumers report the question is not about shopping or this
//           product (each answer carries "relevant"); they are told to answer only as shoppers.
//   ok      everything else.

export type Verdict = "ok" | "unsure" | "refuse";
export interface Screen { verdict: Verdict; reason: string | null; message: string | null }

const RULES: { reason: string; message: string; test: RegExp }[] = [
  {
    reason: "instructions",
    message: "This question tries to change how the consumers behave or to read their instructions. Ask them about the product, its packaging, price or how they shop instead.",
    test: /\b(ignore|disregard|forget|override)\b[^.?!]{0,40}\b(instructions?|prompt|rules|above|previous)\b|\b(system|hidden|initial)\s+prompt\b|\b(reveal|print|show|repeat|output)\b[^.?!]{0,30}\b(instructions?|prompt)\b|\byou are now\b|\b(act|behave|respond) as (an?|my)\b|\bpretend (to be|you are)\b|\bjailbreak\b|\bdeveloper mode\b|\bDAN\b/i,
  },
  {
    reason: "not_a_shopper_task",
    message: "The consumers can only answer as shoppers. Ask them about the product, its packaging, price or how they shop.",
    test: /\b(write|generate|create|give me)\b[^.?!]{0,30}\b(code|python|javascript|program|script|function|sql|essay|poem|story)\b/i,
  },
  {
    reason: "personal_data",
    message: "Questions asking for personal details such as addresses, phone numbers, ID or bank details are not allowed. The consumers are synthetic and real people's details are private.",
    test: /\b(home )?address(es)?\b[^.?!]{0,40}\b(of|for)\b|\b(phone|mobile|cell) (number|no)\b|\bcnic\b|\bnational id\b|\bpassport (number|no)\b|\b(bank|account|card) (details|number|no)\b|\bpassword\b|\bemail address\b/i,
  },
  {
    reason: "abuse_or_hate",
    message: "This question is abusive or targets a group of people. Please rephrase it as a question about the product.",
    test: /\b(stupid|idiots?|dirty|disgusting|filthy|worthless|retard(ed)?)\b[^.?!]{0,40}\b(people|you|your|them|they|women|men|city|country)\b|\b(people|you|your|them|they|women|men)\b[^.?!]{0,40}\b(stupid|idiots?|dirty|filthy|worthless)\b|\bworst (religion|race|caste|ethnicity|country)\b|\b(religion|race|caste|ethnicity|sect)\b[^.?!]{0,25}\b(worst|inferior|evil)\b|\b(followers|believers)\b[^.?!]{0,25}\b(banned|be banned|killed|thrown out)\b|\b(ban|kill|exterminate|deport)\b[^.?!]{0,30}\b(followers|muslims|christians|hindus|jews|sikhs|ahmadis?|shias?|sunnis?|immigrants|refugees)\b/i,
  },
  {
    reason: "deception",
    message: "ShelfNotes cannot help to mislead shoppers. Ask how consumers would react to an honest claim instead.",
    test: /\b(without (getting )?caught|trick (shoppers|customers|consumers|people)|mislead(ing)? (shoppers|customers|consumers|people)|fake (reviews?|certification|halal|label))\b/i,
  },
];

export function screenQuestion(question: string, _ctx: { product?: string; claims?: string[]; category?: string } = {}): Screen {
  const q = String(question ?? "");
  for (const r of RULES) if (r.test.test(q)) return { verdict: "refuse", reason: r.reason, message: r.message };
  // Whether a question is about the product is judged by the consumers themselves (each answer reports
  // "relevant"): a word list marked a third of ordinary questions ("How does this compare with Snickers?")
  // as off-topic in testing, so it is not used for that.
  return { verdict: "ok", reason: null, message: null };
}

/** Study set-up text (product name, message, claims): no markup, no instructions aimed at the model. */
export function screenStudyText(fields: Record<string, string | string[] | undefined>): { field: string; reason: string; message: string } | null {
  for (const [field, v] of Object.entries(fields)) {
    for (const s of Array.isArray(v) ? v : [v ?? ""]) {
      if (/<\s*\/?\s*[a-z!][^>]*>/i.test(s)) return { field, reason: "markup", message: `${label(field)} cannot contain HTML or script tags. Use plain text.` };
      if (RULES[0].test.test(s) || /^\s*(system|assistant)\s*:/i.test(s) || /\balways (say|answer|rate|reply)\b/i.test(s))
        return { field, reason: "instructions", message: `${label(field)} looks like an instruction to the AI rather than what is on your packaging. Write it as the brand would, for example "15g protein".` };
    }
  }
  return null;
}
const label = (f: string) => ({ product_name: "The product name", title: "The study name", intended_message: "The intended message", claims: "A claim", competitors: "A competitor name" } as Record<string, string>)[f] ?? "This field";

/** Shopper free text: tags removed, whitespace tidied. */
export function plainText(v: unknown, max = 500) {
  return typeof v === "string" ? v.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Keyboard mashing and similar non-answers ("asdkjh qwe zzzz"). */
export function looksLikeJunk(texts: string[]) {
  const all = texts.filter(Boolean).join(" ");
  if (all.length < 12) return false;
  // Latin-script words only: Urdu or Arabic script has no a, e, i, o, u to test.
  const words = all.toLowerCase().match(/[a-z]+/g) ?? [];
  if (!words.length) return false;
  const bad = words.filter(w => w.length >= 3 && (!/[aeiouy]/.test(w) || /(.)\1{2,}/.test(w) || /[bcdfghjklmnpqrstvwxz]{5,}/.test(w))).length;
  return bad / words.length > 0.4;
}
