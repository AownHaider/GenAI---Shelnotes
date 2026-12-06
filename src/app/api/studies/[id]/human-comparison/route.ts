import { founderResponse, readVariant, studyId } from "@/lib/study-api";
import { getStudy, refreshHumanComparison } from "@/lib/study-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return founderResponse(request, async user => {
    const id = studyId((await params).id);
    await refreshHumanComparison(id, readVariant(new URL(request.url).searchParams.get("variant")), user.uid);
    return getStudy(id, user.uid);
  });
}
