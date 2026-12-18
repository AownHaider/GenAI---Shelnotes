// Run log: one record per pipeline step the site asks for (an n8n workflow call, or the local
// fallback), kept in the v2_runs collection. It is what the owner's admin page reads: who used what,
// what it cost in AI calls, and which runs failed. Writing the log never breaks the step itself.
import { randomUUID } from "node:crypto";
import { store } from "./store";
import type { Usage } from "./llm";

export const RUNS = "v2_runs";
export type RunKind = "fieldwork" | "analyse" | "ask" | "shopper" | "compare" | "check" | "redesign" | "competitors";

/** Who a run is for: the study, and the account it is billed to (the study's owner, also for public shopper links). */
export interface RunCtx { study_id: string; owner_uid: string | null; owner_email: string | null; public?: boolean }

export interface RunRecord {
  id: string; kind: RunKind; study_id: string | null; owner_uid: string | null; owner_email: string | null; public: boolean;
  started_at: string; finished_at: string; duration_ms: number; status: "ok" | "failed"; error: string | null;
  backend: string; calls: number; prompt_tokens: number; completion_tokens: number; embed_tokens: number; cost_usd: number;
}

// Error text shown to the owner: short, and with anything that looks like a key or a URL removed.
export function cleanError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e ?? "unknown error");
  return msg.replace(/https?:\/\/\S+/g, "[address]").replace(/\b(sk|or|key)[-_][A-Za-z0-9_-]{8,}/gi, "[key]").slice(0, 240);
}

export async function writeRun(r: RunRecord) {
  try { await (await store()).set(RUNS, r.id, r); } catch { /* the log must never fail the step */ }
}

/** Runs one step and records it, whether it succeeds or throws. */
export async function recorded<T>(kind: RunKind, ctx: RunCtx | undefined, backend: string, fn: () => Promise<T>, usageOf: (out: T) => Usage | undefined = o => (o as { usage?: Usage })?.usage): Promise<T> {
  const started = Date.now();
  const base = {
    id: randomUUID(), kind, study_id: ctx?.study_id ?? null, owner_uid: ctx?.owner_uid ?? null, owner_email: ctx?.owner_email ?? null,
    public: !!ctx?.public, started_at: new Date(started).toISOString(), backend,
  };
  try {
    const out = await fn();
    const u = usageOf(out);
    await writeRun({ ...base, finished_at: new Date().toISOString(), duration_ms: Date.now() - started, status: "ok", error: null,
      calls: u?.calls ?? 0, prompt_tokens: u?.prompt_tokens ?? 0, completion_tokens: u?.completion_tokens ?? 0, embed_tokens: u?.embed_tokens ?? 0,
      cost_usd: Math.round((u?.cost_usd ?? 0) * 1e6) / 1e6 });
    return out;
  } catch (e) {
    await writeRun({ ...base, finished_at: new Date().toISOString(), duration_ms: Date.now() - started, status: "failed", error: cleanError(e),
      calls: 0, prompt_tokens: 0, completion_tokens: 0, embed_tokens: 0, cost_usd: 0 });
    throw e;
  }
}

/** Runs since a time, newest first (the collection is small: one record per step). */
export async function runsSince(sinceIso: string, limit = 2000) {
  const all = await (await store()).list<RunRecord>(RUNS, undefined, limit);
  return all.filter(r => r.started_at >= sinceIso).sort((a, b) => b.started_at.localeCompare(a.started_at));
}
