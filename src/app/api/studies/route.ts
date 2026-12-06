import { founderResponse, parseStudyBrief, studyBody } from "@/lib/study-api";
import { createStudy, listStudies } from "@/lib/study-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return founderResponse(request, user => listStudies(user.uid));
}

export function POST(request: Request) {
  return founderResponse(request, async user => {
    const { id, brief } = parseStudyBrief(await studyBody(request));
    return createStudy(brief, id, user);
  }, 201);
}
