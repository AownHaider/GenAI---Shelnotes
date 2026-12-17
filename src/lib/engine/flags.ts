// Guardrail log: refused or flagged input, kept for the owner's admin page (collection v2_flags).
import { randomUUID } from "node:crypto";
import { store } from "./store";

export interface Flag { kind: "ask" | "study_text" | "shopper"; verdict: "refused" | "flagged"; reason: string; text: string; study_id?: string | null; uid?: string | null }

export async function recordFlag(f: Flag) {
  try {
    const db = await store();
    await db.set("v2_flags", randomUUID(), { ...f, text: f.text.slice(0, 500), created_at: new Date().toISOString() });
  } catch { /* the log must never break the request it describes */ }
}
