import { handle } from "@/lib/engine/api";
import { isMarket, marketSummary } from "@/lib/engine/markets";
import { StudyError } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(_: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const code = (await params).code.toUpperCase();
    if (!isMarket(code)) throw new StudyError("Unknown market.", 404);
    return marketSummary(code);
  });
}
