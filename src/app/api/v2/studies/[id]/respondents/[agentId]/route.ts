import { handle, user } from "@/lib/engine/api";
import { getRespondent } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ id: string; agentId: string }> }) {
  return handle(async () => { const p = await params; return getRespondent(p.id, (await user(request)).uid, p.agentId); });
}
