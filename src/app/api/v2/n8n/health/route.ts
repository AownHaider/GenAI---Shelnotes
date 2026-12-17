import { handle } from "@/lib/engine/api";
import { requireN8n } from "@/lib/engine/n8n-auth";
import { dailyStats } from "@/lib/engine/owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called by the "G09 Daily health check" n8n workflow: the last 24 hours of runs, failures and cost.
export function GET(request: Request) {
  return handle(async () => { requireN8n(request); return dailyStats(); });
}
