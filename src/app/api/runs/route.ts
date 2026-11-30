import { studyBody, studyId, studyResponse } from "@/lib/study-api";
import { runSavedStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 240;

export function POST(request: Request) {
  return studyResponse(async () => runSavedStudy(studyId((await studyBody(request)).studyId), false));
}
