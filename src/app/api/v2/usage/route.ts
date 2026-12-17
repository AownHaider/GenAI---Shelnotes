import { handle, user } from "@/lib/engine/api";
import { myUsage } from "@/lib/engine/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The signed-in customer's own activity by week (never anyone else's).
export function GET(request: Request) {
  return handle(async () => myUsage((await user(request)).uid));
}
