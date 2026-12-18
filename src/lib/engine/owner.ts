// The owner's admin page: who signed up, what each customer used and cost in AI calls, which runs
// failed, and the latest daily health check written by the scheduled n8n workflow.
import { store, devMode } from "./store";
import { COL } from "./service";
import { RUNS, runsSince, type RunRecord } from "./runlog";
import type { Usage } from "./llm";

export const PKR_PER_USD = 280; // an estimate, labelled as such wherever it is shown
export const DIGESTS = "v2_digests";

interface StudyRow { _id: string; owner_uid: string; owner_email: string | null; created_at: string; status: string; usage?: Usage; asks_used?: number; title?: string }
interface UserRow { _id: string; email?: string; plan?: string; studies?: string[] }
interface AuthRow { uid: string; email: string | null; created: string | null; last_sign_in: string | null }

async function authUsers(): Promise<AuthRow[]> {
  if (devMode()) return [];
  try {
    const { getFirebaseAdmin } = await import("@/lib/firebase-admin");
    const admin = getFirebaseAdmin();
    if (admin.mode !== "configured") return [];
    const { getAuth } = await import("firebase-admin/auth");
    const out: AuthRow[] = [];
    let page: string | undefined;
    do {
      const r = await getAuth(admin.app).listUsers(1000, page);
      for (const u of r.users) out.push({ uid: u.uid, email: u.email ?? null, created: u.metadata.creationTime ? new Date(u.metadata.creationTime).toISOString() : null, last_sign_in: u.metadata.lastSignInTime ? new Date(u.metadata.lastSignInTime).toISOString() : null });
      page = r.pageToken;
    } while (page && out.length < 5000);
    return out;
  } catch { return []; }
}

const FLAGS = "v2_flags";
interface FlagRow { kind: string; verdict: string; reason: string; text: string; study_id?: string | null; uid?: string | null; created_at: string }

const usd = (v: number) => Math.round(v * 10000) / 10000;

export async function ownerOverview(ownerEmails: string[]) {
  const db = await store();
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
  const [studies, users, auth, runs, digests, flags] = await Promise.all([
    db.list<StudyRow>(COL, undefined, 5000, ["owner_uid", "owner_email", "created_at", "status", "usage", "asks_used", "title"]),
    db.list<UserRow>("v2_users", undefined, 5000),
    authUsers(),
    runsSince(new Date(Date.now() - 90 * 864e5).toISOString(), 5000),
    db.list<{ created_at: string; digest: string; stats: unknown }>(DIGESTS, undefined, 200),
    db.list<FlagRow>(FLAGS, undefined, 1000),
  ]);
  // Everyone who signed in at least once, plus anyone with v2 data (in local development there is no Auth list).
  const ids = new Set<string>([...auth.map(a => a.uid), ...users.map(u => u._id), ...studies.map(s => s.owner_uid)]);
  const customers = [...ids].map(uid => {
    const a = auth.find(x => x.uid === uid), u = users.find(x => x._id === uid);
    const mine = studies.filter(s => s.owner_uid === uid), myRuns = runs.filter(r => r.owner_uid === uid);
    const email = a?.email ?? u?.email ?? mine[0]?.owner_email ?? null;
    const studyCost = mine.reduce((t, s) => t + (s.usage?.cost_usd ?? 0), 0);
    const shopperCost = myRuns.filter(r => r.kind === "shopper").reduce((t, r) => t + r.cost_usd, 0);
    const cost = studyCost + shopperCost;
    return {
      uid, email, signed_up: a?.created ?? null, last_sign_in: a?.last_sign_in ?? null,
      plan: email && ownerEmails.includes(email.toLowerCase()) ? "owner" : u?.plan === "pro" ? "pro" : "free",
      studies_30d: mine.filter(s => s.created_at >= monthAgo).length, studies_total: mine.length,
      questions: mine.reduce((t, s) => t + (s.asks_used ?? 0), 0),
      real_shoppers: myRuns.filter(r => r.kind === "shopper" && r.status === "ok").length,
      runs: myRuns.length, failed_runs: myRuns.filter(r => r.status === "failed").length,
      cost_usd: usd(cost), cost_pkr: Math.round(cost * PKR_PER_USD * 100) / 100,
    };
  }).sort((x, y) => y.cost_usd - x.cost_usd || (y.signed_up ?? "").localeCompare(x.signed_up ?? ""));
  const failed = runs.filter(r => r.status === "failed");
  const byUid = new Map(customers.map(c => [c.uid, c.email]));
  const runRow = (r: RunRecord) => ({ ...r, owner_email: r.owner_email ?? (r.owner_uid ? byUid.get(r.owner_uid) ?? null : null) });
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const latest = digests.sort((x, y) => y.created_at.localeCompare(x.created_at))[0] ?? null;
  return {
    pkr_per_usd: PKR_PER_USD,
    totals: {
      customers: customers.length, studies: studies.length, runs_7d: runs.filter(r => r.started_at >= week).length,
      failed_7d: failed.filter(r => r.started_at >= week).length,
      cost_usd: usd(customers.reduce((t, c) => t + c.cost_usd, 0)),
    },
    customers,
    // failed runs first, then the most recent
    runs: [...failed, ...runs.filter(r => r.status === "ok")].slice(0, 200).map(runRow),
    digest: latest,
    // Guardrail log written by flags.ts. Shopper flags have no uid, so they go to the study's owner.
    flags: flags.sort((x, y) => (y.created_at ?? "").localeCompare(x.created_at ?? "")).slice(0, 200).map(f => {
      const uid = f.uid ?? studies.find(st => st._id === f.study_id)?.owner_uid ?? null;
      return { kind: f.kind, verdict: f.verdict, reason: f.reason, text: f.text, study_id: f.study_id ?? null, created_at: f.created_at,
        email: uid ? byUid.get(uid) ?? null : null, public: f.kind === "shopper" };
    }),
  };
}

/** Yesterday's activity, for the scheduled daily health check (called by n8n). */
export async function dailyStats() {
  const since = new Date(Date.now() - 864e5).toISOString();
  const runs = await runsSince(since);
  const kinds = ["fieldwork", "analyse", "ask", "shopper", "compare", "check", "redesign", "competitors"] as const;
  const studies = await (await store()).list<StudyRow>(COL, undefined, 5000, ["created_at", "status", "owner_uid"]);
  return {
    since, until: new Date().toISOString(),
    runs: runs.length, failed: runs.filter(r => r.status === "failed").length,
    by_kind: Object.fromEntries(kinds.map(k => [k, { runs: runs.filter(r => r.kind === k).length, failed: runs.filter(r => r.kind === k && r.status === "failed").length }])),
    errors: [...new Set(runs.filter(r => r.status === "failed").map(r => `${r.kind}: ${r.error}`))].slice(0, 8),
    new_studies: studies.filter(s => s.created_at >= since).length,
    active_customers: new Set(runs.map(r => r.owner_uid).filter(Boolean)).size,
    cost_usd: usd(runs.reduce((t, r) => t + r.cost_usd, 0)),
    slowest_ms: runs.reduce((t, r) => Math.max(t, r.duration_ms), 0),
  };
}

export async function saveDigest(digest: string, stats: unknown) {
  const db = await store();
  const at = new Date().toISOString();
  await db.set(DIGESTS, at.replace(/[:.]/g, "-"), { created_at: at, digest: digest.slice(0, 3000), stats });
  return { saved: true, created_at: at };
}

export { RUNS };
