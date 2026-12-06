import { founderResponse, readVariant, studyId } from "@/lib/study-api";
import { runSavedStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 240;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return founderResponse(request, async user =>
    runSavedStudy(studyId((await params).id), true, user.uid, readVariant(new URL(request.url).searchParams.get("variant"))));
}
