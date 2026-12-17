import { body, handle, setPlan, user } from "@/lib/engine/api";
import { llmMode } from "@/lib/engine/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Test mode: changes the customer's plan in the database. No payment is taken.
export function POST(request: Request) {
  return handle(async () => {
    const u = await user(request);
    const p = await setPlan(u, (await body(request, 1000)).plan);
    return { uid: u.uid, email: u.email, plan: p.plan, limits: p.limits, used: p.used, llm_mode: llmMode() };
  });
}
