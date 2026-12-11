import { founderResponse, readVariant, studyBody, studyId } from "@/lib/study-api";
import { compareSavedDesigns, runN8nEvaluation, runSavedStudy } from "@/lib/study-store";
import { getN8nEnv } from "@/lib/env";

export const runtime = "nodejs";
export const maxDuration = 300;

export function POST(request: Request) {
  return founderResponse(request, async user => {
    const input = await studyBody(request, 8192);
    const id = studyId(input.studyId);
    const { evaluateUrl } = getN8nEnv();
    if (evaluateUrl) return runN8nEvaluation(id, user.uid, evaluateUrl, {
      compare: input.compare === true, requestedVariant: input.variant === undefined ? undefined : readVariant(input.variant),
    });
    return input.compare === true ? compareSavedDesigns(id, user.uid) : runSavedStudy(id, false, user.uid, readVariant(input.variant));
  });
}
