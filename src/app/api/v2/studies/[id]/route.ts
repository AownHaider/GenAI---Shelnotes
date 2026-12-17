import { handle, user } from "@/lib/engine/api";
import { getResults } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => getResults((await params).id, (await user(request)).uid));
}
