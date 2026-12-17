import "server-only";
import { AuthError, requireAuthenticatedUser, type AuthenticatedUser } from "@/lib/auth-server";
import { LlmError } from "./llm";
import { StudyError } from "./service";
import { StepError } from "./pipeline";
import { StoreError, devMode, store } from "./store";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function handle(action: () => Promise<unknown>, status = 200) {
  try {
    return json(await action(), status);
  } catch (e) {
    if (e instanceof StudyError || e instanceof AuthError || e instanceof StoreError || e instanceof LlmError || e instanceof StepError) return json({ error: e.message }, e.status);
    console.error("v2 api error", e instanceof Error ? e.message : e);
    return json({ error: "Something went wrong on our side. Nothing you entered was lost. Please try again in a minute." }, 500);
  }
}

export async function user(request: Request): Promise<AuthenticatedUser> {
  if (devMode() && process.env.SHELFNOTES_DEV_AUTH === "1") return { uid: "dev-user", email: "dev@example.com", name: "Dev" };
  return requireAuthenticatedUser(request);
}

export async function body(request: Request, max = 4_000_000): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new StudyError("Send JSON.", 415);
  const text = await request.text();
  if (text.length > max) throw new StudyError("Request is too large.", 413);
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v;
  } catch { throw new StudyError("Invalid JSON.", 400); }
}

// ---------------------------------------------------------------------------
// Plans and usage limits
// ---------------------------------------------------------------------------
export const PLANS = {
  free: { label: "Free", studies_per_30d: 20, max_per_design: 100, max_designs: 3, asks_per_study: 50, human_responses: 300 },
  pro: { label: "Pro", studies_per_30d: 40, max_per_design: 200, max_designs: 3, asks_per_study: 100, human_responses: 300 },
  owner: { label: "Owner", studies_per_30d: 1000, max_per_design: 200, max_designs: 3, asks_per_study: 1000, human_responses: 300 },
} as const;
export type PlanId = keyof typeof PLANS;

export function isOwner(u: AuthenticatedUser) {
  const owners = (process.env.SHELFNOTES_OWNER_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  return !!u.email && owners.includes(u.email.toLowerCase());
}

interface UserDoc { plan?: PlanId; studies?: string[] } // ISO timestamps of study creations

export async function planFor(u: AuthenticatedUser) {
  const db = await store();
  const d = (await db.get<UserDoc>("v2_users", u.uid)) ?? {};
  const plan: PlanId = isOwner(u) ? "owner" : d.plan === "pro" ? "pro" : "free";
  const since = Date.now() - 30 * 864e5;
  const recent = (d.studies ?? []).filter(t => Date.parse(t) > since);
  return { plan, limits: PLANS[plan], used: { studies_30d: recent.length }, doc: d };
}

export async function chargeStudy(u: AuthenticatedUser, nPerDesign: number, designs: number) {
  const p = await planFor(u);
  if (p.used.studies_30d >= p.limits.studies_per_30d) throw new StudyError(`Your ${p.limits.label} plan allows ${p.limits.studies_per_30d} studies per 30 days. Upgrade or wait for credits to renew.`, 402);
  if (nPerDesign > p.limits.max_per_design) throw new StudyError(`Your ${p.limits.label} plan allows up to ${p.limits.max_per_design} consumers per design.`, 402);
  if (designs > p.limits.max_designs) throw new StudyError(`Up to ${p.limits.max_designs} designs per study.`, 402);
  const db = await store();
  const since = Date.now() - 30 * 864e5;
  await db.merge("v2_users", u.uid, { email: u.email, studies: [...(p.doc.studies ?? []).filter(t => Date.parse(t) > since), new Date().toISOString()] });
}
