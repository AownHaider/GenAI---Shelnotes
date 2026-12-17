import { handle, user } from "@/lib/engine/api";
import { humanComparison } from "@/lib/engine/human";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => humanComparison((await params).id, (await user(request)).uid));
}
