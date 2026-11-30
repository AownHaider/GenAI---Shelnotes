import { studyId, studyResponse } from "@/lib/study-api";
import { refreshHumanComparison } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => refreshHumanComparison(studyId((await params).id)));
}
