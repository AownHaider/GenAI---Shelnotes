import { founderResponse, studyId } from "@/lib/study-api";
import { deleteStudy, getStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 240;

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return founderResponse(request, async user => getStudy(studyId((await params).id), user.uid));
}

export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return founderResponse(request, async user => deleteStudy(studyId((await params).id), user.uid));
}
