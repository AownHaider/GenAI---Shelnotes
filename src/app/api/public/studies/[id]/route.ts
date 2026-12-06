import { readVariant, studyId, studyResponse } from "@/lib/study-api";
import { getPublicStudy } from "@/lib/study-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studyResponse(async () => getPublicStudy(studyId((await params).id), readVariant(new URL(request.url).searchParams.get("variant"))));
}
