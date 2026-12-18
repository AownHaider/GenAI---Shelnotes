import { handle, user } from "@/lib/engine/api";
import { deleteStudy, getResults } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => getResults((await params).id, (await user(request)).uid));
}

export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => deleteStudy((await params).id, (await user(request)).uid));
}
