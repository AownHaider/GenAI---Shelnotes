import { body, handle } from "@/lib/engine/api";
import { audienceSize, isMarket, type AudienceFilter } from "@/lib/engine/markets";
import { StudyError } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return handle(async () => {
    const code = (await params).code.toUpperCase();
    if (!isMarket(code)) throw new StudyError("Unknown market.", 404);
    return audienceSize(code, (await body(request, 20_000)) as AudienceFilter);
  });
}
