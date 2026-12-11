import { founderResponse, readVariant, studyId } from "@/lib/study-api";
import { runN8nEvaluation, runSavedStudy } from "@/lib/study-store";
import { getN8nEnv } from "@/lib/env";

export const runtime = "nodejs";
export const maxDuration = 300;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return founderResponse(request, async user => {
    const id = studyId((await params).id);
    const variant = new URL(request.url).searchParams.get("variant");
    const { evaluateUrl } = getN8nEnv();
    return evaluateUrl ? runN8nEvaluation(id, user.uid, evaluateUrl, {
      retry: true, requestedVariant: variant === null ? undefined : readVariant(variant),
    }) : runSavedStudy(id, true, user.uid, readVariant(variant));
  });
}
