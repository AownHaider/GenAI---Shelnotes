import { field, studyBody, studyId, studyResponse } from "@/lib/study-api";
import { askFocusGroup } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => {
    const id = studyId((await params).id);
    const data = await studyBody(request, 8192);
    return askFocusGroup(id, field(data, "question", 500), studyId(data.target));
  });
}
