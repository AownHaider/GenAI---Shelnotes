import { handle, user } from "@/lib/engine/api";
import { finalize } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => finalize((await params).id, (await user(request)).uid));
}
