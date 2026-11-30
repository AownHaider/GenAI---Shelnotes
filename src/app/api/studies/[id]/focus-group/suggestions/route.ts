import { studyId, studyResponse } from "@/lib/study-api";
import { focusGroupSuggestions } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => focusGroupSuggestions(studyId((await params).id)));
}
