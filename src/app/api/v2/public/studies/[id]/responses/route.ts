import { body, handle } from "@/lib/engine/api";
import { submitHuman } from "@/lib/engine/human";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => submitHuman((await params).id, await body(request, 60_000)), 201);
}
