import { generateHumanFollowup, PipelineError } from "@/lib/ai-pipeline";
import { parseHumanRatings } from "@/lib/human-api";
import { studyBody, studyId, studyResponse } from "@/lib/study-api";
import { getPublicStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => {
    const ratings = parseHumanRatings(await studyBody(request, 8192));
    await getPublicStudy(studyId((await params).id));
    try {
      return { question: await generateHumanFollowup(ratings) };
    } catch (error) {
      if (!(error instanceof PipelineError)) throw error;
      return { question: "What specific detail on the packaging most influenced your first impression?" };
    }
  });
}
