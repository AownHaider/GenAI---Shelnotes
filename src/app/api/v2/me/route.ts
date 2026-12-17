import { handle, isOwner, planFor, user } from "@/lib/engine/api";
import { llmMode } from "@/lib/engine/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handle(async () => {
    const u = await user(request);
    const p = await planFor(u);
    return { uid: u.uid, email: u.email, plan: p.plan, limits: p.limits, used: p.used, llm_mode: llmMode(), is_owner: isOwner(u) };
  });
}
