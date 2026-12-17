import { handle } from "@/lib/engine/api";
import { publicStudyInfo } from "@/lib/engine/human";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => publicStudyInfo((await params).id));
}
