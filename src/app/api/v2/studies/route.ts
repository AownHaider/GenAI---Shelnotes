import { body, chargeStudy, handle, user } from "@/lib/engine/api";
import { GuardError, assertPackaging, createStudy, listStudies, parseCreate } from "@/lib/engine/service";
import { recordFlag } from "@/lib/engine/flags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handle(async () => listStudies((await user(request)).uid));
}

export function POST(request: Request) {
  return handle(async () => {
    const u = await user(request);
    let input;
    try { input = parseCreate(await body(request)); }
    catch (e) { if (e instanceof GuardError) await recordFlag({ kind: "study_text", verdict: "refused", reason: e.reason, text: e.text, uid: u.uid }); throw e; }
    await assertPackaging(input.designs, input.category, u);
    await chargeStudy(u, input.n_per_design ?? 60, input.designs.length);
    return createStudy(input, u);
  }, 201);
}
