import { body, handle } from "@/lib/engine/api";
import { requireN8n } from "@/lib/engine/n8n-auth";
import { saveDigest } from "@/lib/engine/owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The daily health check posts its written digest back here; the admin page shows the latest one.
export function POST(request: Request) {
  return handle(async () => {
    requireN8n(request);
    const b = await body(request, 50_000);
    const digest = typeof b.digest === "string" && b.digest.trim() ? b.digest.trim() : "The health check ran, but no digest was written.";
    return saveDigest(digest, b.stats ?? null);
  });
}
