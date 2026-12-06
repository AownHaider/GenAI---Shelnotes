import { parseHumanSubmission } from "@/lib/human-api";
import { readVariant, studyBody, studyId, studyResponse } from "@/lib/study-api";
import { refreshHumanComparison, saveHumanResponse } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => {
    const study_id = studyId((await params).id);
    const variant_id = readVariant(new URL(request.url).searchParams.get("variant"));
    const response = parseHumanSubmission(await studyBody(request, 8192));
    await saveHumanResponse({ ...response, study_id, variant_id, created_at: new Date().toISOString() });
    // An accepted response remains accepted if the comparison provider is unavailable.
    await refreshHumanComparison(study_id, variant_id).catch(() => undefined);
    return { accepted: true };
  }, 201);
}
