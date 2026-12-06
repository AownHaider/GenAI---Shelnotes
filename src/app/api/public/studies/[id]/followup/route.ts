import { PipelineError } from "@/lib/ai-pipeline";
import { parseHumanRatings } from "@/lib/human-api";
import { readVariant, studyBody, studyId, studyResponse } from "@/lib/study-api";
import { runHumanFollowup } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => {
    const ratings = parseHumanRatings(await studyBody(request, 8192));
    const id = studyId((await params).id);
    try {
      return { question: await runHumanFollowup(id, ratings, readVariant(new URL(request.url).searchParams.get("variant"))) };
    } catch (error) {
      if (!(error instanceof PipelineError)) throw error;
      return { question: "What specific detail on the packaging most influenced your first impression?" };
    }
  });
}
