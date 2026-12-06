import { founderResponse, studyId } from "@/lib/study-api";
import { focusGroupSuggestions } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return founderResponse(request, async user => focusGroupSuggestions(studyId((await params).id), user.uid));
}
