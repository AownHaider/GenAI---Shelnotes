// Turns a synthetic agent into first-person grounding text built only from its
// survey answers (not identity labels or segment names: research shows label-
// conditioned personas flatten into stereotypes), and assigns ELM processing depth.
import type { Agent, MarketCode } from "./markets";
import type { CategoryPack } from "./categories";
import { Rng } from "./rng";

const IMPORTANCE = ["very important", "rather important", "not very important", "not at all important"];
const CONF = ["a great deal of", "quite a lot of", "not very much", "no"];
const FREQ = ["every day", "every week", "about monthly", "less than monthly", "never"];
const WORRY = ["very much", "a good deal", "not much", "not at all"];
const HEALTH = ["very good", "good", "fair", "poor", "very poor"];
const HAPPY = ["very happy", "rather happy", "not very happy", "not at all happy"];
const SAVE = ["we managed to save money", "we just got by", "we spent some savings", "we spent our savings and borrowed money"];
const CLASS = ["upper class", "upper middle class", "lower middle class", "working class", "lower class"];
const PRIORITY = ["maintaining order in the nation", "giving people more say in government decisions", "fighting rising prices", "protecting freedom of speech"];
const ATTEND = ["more than once a week", "once a week", "once a month", "only on special holy days", "once a year", "less often than once a year", "never"];
const EMPLOY: Record<string, string> = {
  "full-time": "I work full-time", "part-time": "I work part-time", "self-employed": "I am self-employed",
  retired: "I am retired", homemaker: "I look after the home", student: "I am a student", unemployed: "I am currently unemployed", other: "",
};
const EDU: Record<MarketCode, Record<string, string>> = {
  PAK: { lower: "I studied up to primary or middle school, or not at all", middle: "I studied up to matric or intermediate", higher: "I have a university degree" },
  USA: { lower: "I did not finish high school", middle: "I finished high school and maybe some college", higher: "I have a college degree" },
};

const at = (arr: string[], v: number | null | undefined) => (v == null || v < 1 || v > arr.length ? null : arr[v - 1]);

export function groundingText(a: Agent, market: MarketCode): string {
  const x = a.answers;
  const lines: string[] = [];
  const place = a.region ? `${a.urban === "rural" ? "a rural area" : "a town or city"} in ${a.region.replace(" (incl. ICT)", "")}` : (a.urban === "rural" ? "a rural area" : "a town or city");
  lines.push(`I am a ${a.age}-year-old ${a.sex === "female" ? "woman" : "man"} living in ${place}${market === "PAK" ? ", Pakistan" : ", United States"}.`);
  const fam: string[] = [];
  if (a.married) fam.push(a.married === "married/partnered" ? "I am married" : "I am not married");
  if (a.household_size) fam.push(`there are ${a.household_size} people in my household`);
  if (fam.length) lines.push(cap(fam.join(" and ")) + ".");
  if (a.education) lines.push(EDU[market][a.education] + ".");
  if (a.employment && EMPLOY[a.employment]) lines.push(EMPLOY[a.employment] + ".");
  const money: string[] = [];
  if (x.Q288) money.push(`on a 1-10 income ladder for my country my household is at step ${x.Q288}`);
  if (at(CLASS, x.Q287)) money.push(`I'd call us ${at(CLASS, x.Q287)}`);
  if (money.length) lines.push(cap(money.join("; ")) + ".");
  if (at(SAVE, x.Q286)) lines.push(`Over the past year ${at(SAVE, x.Q286)}.`);
  if (x.Q50) lines.push(`My satisfaction with my household's finances is ${x.Q50} out of 10.`);
  const worries: string[] = [];
  if (at(WORRY, x.Q142)) worries.push(`losing my job or not finding one worries me ${at(WORRY, x.Q142)}`);
  if (at(WORRY, x.Q143)) worries.push(`not being able to give my children a good education worries me ${at(WORRY, x.Q143)}`);
  if (worries.length) lines.push(cap(worries.join("; ")) + ".");
  if (at(HEALTH, x.Q47)) lines.push(`My health these days is ${at(HEALTH, x.Q47)}, and taking everything together I am ${at(HAPPY, x.Q46) ?? "fairly happy"}.`);
  if (x.Q48) lines.push(`How much control I feel over my life: ${x.Q48} out of 10.`);
  const imp: string[] = [];
  if (at(IMPORTANCE, x.Q1)) imp.push(`family is ${at(IMPORTANCE, x.Q1)}`);
  if (at(IMPORTANCE, x.Q2)) imp.push(`friends are ${at(IMPORTANCE, x.Q2)}`);
  if (at(IMPORTANCE, x.Q3)) imp.push(`leisure time is ${at(IMPORTANCE, x.Q3)}`);
  if (at(IMPORTANCE, x.Q5)) imp.push(`work is ${at(IMPORTANCE, x.Q5)}`);
  if (at(IMPORTANCE, x.Q6)) imp.push(`religion is ${at(IMPORTANCE, x.Q6)}`);
  if (imp.length) lines.push(`In my life, ${imp.join(", ")}.`);
  if (x.Q164) lines.push(`God's importance in my life is ${x.Q164} out of 10${at(ATTEND, x.Q171) ? `, and I attend religious services ${at(ATTEND, x.Q171)}` : ""}.`);
  const vals: string[] = [];
  if (x.Q13 === 1) vals.push("thrift and saving");
  if (x.Q8 === 1) vals.push("independence");
  if (x.Q11 === 1) vals.push("imagination");
  if (vals.length) lines.push(`Qualities I most want children to learn include ${vals.join(", ")}.`);
  if (x.Q57) lines.push(x.Q57 === 1 ? "I think most people can be trusted." : "I think you need to be very careful in dealing with people.");
  const conf: string[] = [];
  if (at(CONF, x.Q77)) conf.push(`${at(CONF, x.Q77)} confidence in major companies`);
  if (at(CONF, x.Q66)) conf.push(`${at(CONF, x.Q66)} confidence in the press`);
  if (at(CONF, x.Q67)) conf.push(`${at(CONF, x.Q67)} confidence in television`);
  if (conf.length) lines.push(`I have ${conf.join(", ")}.`);
  const media: string[] = [];
  if (at(FREQ, x.Q202)) media.push(`TV news ${at(FREQ, x.Q202)}`);
  if (at(FREQ, x.Q201)) media.push(`newspapers ${at(FREQ, x.Q201)}`);
  if (at(FREQ, x.Q206)) media.push(`the internet ${at(FREQ, x.Q206)}`);
  if (at(FREQ, x.Q207)) media.push(`social media ${at(FREQ, x.Q207)}`);
  if (media.length) lines.push(`To learn what is going on I use ${media.join(", ")}.`);
  if (x.Q158) lines.push(`"Science and technology are making our lives healthier and easier": I agree ${x.Q158} out of 10.`);
  if (at(PRIORITY, x.Q154)) lines.push(`If I had to choose, the most important national aim is ${at(PRIORITY, x.Q154)}.`);
  if (x.Q111 === 1 || x.Q111 === 2) lines.push(x.Q111 === 1 ? "Protecting the environment should come first, even if growth slows." : "Economic growth and jobs should come first, even if the environment suffers somewhat.");
  return lines.join(" ");
}

function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }

// ---------------------------------------------------------------------------
// ELM processing depth
// ---------------------------------------------------------------------------
export type Channel = "corner_store" | "supermarket" | "online" | "convenience";
export const CHANNELS: Record<Channel, { label: string; time: number; scene: string }> = {
  corner_store: { label: "Corner store / kiryana", time: 0.2, scene: "You are at a small neighbourhood shop. Packs are displayed behind the counter and in hanging strips; you see this pack from about a metre away while asking for other things." },
  convenience: { label: "Convenience store / petrol station", time: 0.25, scene: "You are in a convenience store on the way somewhere, in a hurry, scanning a crowded shelf." },
  supermarket: { label: "Supermarket aisle", time: 0.55, scene: "You are walking down a supermarket aisle with several brands on the shelf in front of you." },
  online: { label: "Online / quick commerce", time: 0.8, scene: "You are scrolling a shopping app; this pack appears as a product image in a list." },
};

export interface Depth { mode: "glance" | "considered"; motivation: number; ability: number; p_considered: number }

/**
 * Elaboration Likelihood Model: central (considered) processing needs both
 * motivation and ability. Motivation = category involvement + need-for-cognition
 * proxy (education, post-materialism, valuing independence) + price stakes for
 * the financially pressed. Ability = reading ease (education) + time available
 * in the channel. Low elaboration -> a short glance at a low-resolution image.
 */
export function processingDepth(a: Agent, cat: CategoryPack, channel: Channel, priceStakes: number, rng: Rng): Depth {
  const edu = a.education === "higher" ? 1 : a.education === "middle" ? 0.55 : 0.15;
  const nfc = 0.5 * edu + 0.25 * (a.indices.postmaterialism ?? 0.5) + 0.25 * (a.indices.independence ?? 0.3);
  const pressure = 1 - (a.indices.financial_security ?? 0.5);
  const motivation = clamp(0.45 * cat.involvement + 0.3 * nfc + 0.25 * pressure * priceStakes);
  const ability = clamp(0.55 * edu + 0.45 * CHANNELS[channel].time);
  const p = 1 / (1 + Math.exp(-6 * ((motivation + ability) / 2 - 0.42)));
  return { mode: rng.next() < p ? "considered" : "glance", motivation: r3(motivation), ability: r3(ability), p_considered: r3(p) };
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
