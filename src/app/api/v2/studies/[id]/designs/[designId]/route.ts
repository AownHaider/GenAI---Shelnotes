import { handle, user } from "@/lib/engine/api";
import { COL, StudyError, getStudy } from "@/lib/engine/service";
import { store } from "@/lib/engine/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request, { params }: { params: Promise<{ id: string; designId: string }> }) {
  return handle(async () => {
    const p = await params;
    await getStudy(p.id, (await user(request)).uid);
    const d = await (await store()).get<{ image: string; glance_image: string | null; label: string }>(`${COL}/${p.id}/designs`, p.designId);
    if (!d) throw new StudyError("Design not found.", 404);
    return d;
  });
}
