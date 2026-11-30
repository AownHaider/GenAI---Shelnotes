import { studyId, studyResponse } from "@/lib/study-api";
import { runSavedStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 240;

export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => runSavedStudy(studyId((await params).id), true));
}
