import { parseStudyBrief, studyBody, studyResponse } from "@/lib/study-api";
import { createStudy, listStudies } from "@/lib/study-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return studyResponse(listStudies);
}

export function POST(request: Request) {
  return studyResponse(async () => {
    const { id, brief } = parseStudyBrief(await studyBody(request));
    return createStudy(brief, id);
  }, 201);
}
