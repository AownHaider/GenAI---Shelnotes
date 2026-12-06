import { founderResponse, readVariant, studyBody, studyId } from "@/lib/study-api";
import { compareSavedDesigns, runSavedStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 240;

export function POST(request: Request) {
  return founderResponse(request, async user => {
    const input = await studyBody(request, 8192);
    const id = studyId(input.studyId);
    return input.compare === true ? compareSavedDesigns(id, user.uid) : runSavedStudy(id, false, user.uid, readVariant(input.variant));
  });
}
