import "server-only";
import { AuthError, requireAuthenticatedUser, type AuthenticatedUser } from "@/lib/auth-server";
import { LlmError } from "./llm";
import { StudyError } from "./service";
import { StepError } from "./pipeline";
import { StoreError, devMode, store } from "./store";
import { PLANS, isOwnerEmail, limitMessage, planId, type UserDoc } from "./plans";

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
export { PLANS, type PlanId } from "./plans";

export function isOwner(u: AuthenticatedUser) {
  return isOwnerEmail(u.email);
}

export async function planFor(u: AuthenticatedUser) {
  const db = await store();
  const d = (await db.get<UserDoc>("v2_users", u.uid)) ?? {};
  const plan = planId(d, u.email);
  const since = Date.now() - 30 * 864e5;
  const recent = (d.studies ?? []).filter(t => Date.parse(t) > since);
  return { plan, limits: PLANS[plan], used: { studies_30d: recent.length }, doc: d };
}

/** Test-mode upgrade or downgrade: changes the plan stored for this customer. No payment is taken. */
export async function setPlan(u: AuthenticatedUser, plan: unknown) {
  if (plan !== "free" && plan !== "pro") throw new StudyError("Choose the Free or Pro plan.", 400);
  if (isOwner(u)) throw new StudyError("The owner account is not on a customer plan.", 400);
  const db = await store();
  await db.merge("v2_users", u.uid, { email: u.email, plan, plan_changed_at: new Date().toISOString() });
  return planFor(u);
}

export async function chargeStudy(u: AuthenticatedUser, nPerDesign: number, designs: number) {
  const p = await planFor(u);
  if (p.used.studies_30d >= p.limits.studies_per_30d) throw new StudyError(`You have used all ${p.limits.studies_per_30d} studies for the last 30 days. ${limitMessage(p.plan, `${p.limits.studies_per_30d} studies every 30 days`)}`, 402);
  if (nPerDesign > p.limits.max_per_design) throw new StudyError(limitMessage(p.plan, `up to ${p.limits.max_per_design} consumers per design`), 402);
  if (designs > p.limits.max_designs) throw new StudyError(`Up to ${p.limits.max_designs} designs per study.`, 402);
  const db = await store();
  const since = Date.now() - 30 * 864e5;
  await db.merge("v2_users", u.uid, { email: u.email, studies: [...(p.doc.studies ?? []).filter(t => Date.parse(t) > since), new Date().toISOString()] });
}
