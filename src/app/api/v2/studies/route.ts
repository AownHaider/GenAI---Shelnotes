import { body, chargeStudy, handle, user } from "@/lib/engine/api";
import { createStudy, listStudies, parseCreate } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handle(async () => listStudies((await user(request)).uid));
}

export function POST(request: Request) {
  return handle(async () => {
    const u = await user(request);
    const input = parseCreate(await body(request));
    await chargeStudy(u, input.n_per_design ?? 60, input.designs.length);
    return createStudy(input, u);
  }, 201);
}
