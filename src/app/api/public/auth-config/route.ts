import { getFirebaseWebConfig } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(getFirebaseWebConfig(), { headers: { "Cache-Control": "no-store" } });
}
