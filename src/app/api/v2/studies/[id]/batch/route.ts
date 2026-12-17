import { body, handle, user } from "@/lib/engine/api";
import { runBatch } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const u = await user(request);
    const b = await body(request, 2000);
    return runBatch((await params).id, u.uid, Number(b.batch));
  });
}
