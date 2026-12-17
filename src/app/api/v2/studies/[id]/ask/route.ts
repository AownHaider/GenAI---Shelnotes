import { body, handle, planFor, user } from "@/lib/engine/api";
import { limitMessage } from "@/lib/engine/plans";
import { askMarket, listAsks } from "@/lib/engine/ask";
import { StudyError, getStudy } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => listAsks((await params).id, (await user(request)).uid));
}

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const u = await user(request);
    const id = (await params).id;
    const doc = await getStudy(id, u.uid) as { asks_used?: number };
    const p = await planFor(u);
    if ((doc.asks_used ?? 0) >= p.limits.asks_per_study) throw new StudyError(limitMessage(p.plan, `${p.limits.asks_per_study} follow-up questions per study`), 402);
    return askMarket(id, u.uid, await body(request, 5000));
  });
}
