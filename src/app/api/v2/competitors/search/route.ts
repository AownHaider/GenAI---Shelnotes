import { body, handle, user } from "@/lib/engine/api";
import { StudyError } from "@/lib/engine/service";
import { runFindCompetitor } from "@/lib/engine/runner";
import { locale } from "@/lib/engine/locale";
import { signUrl } from "@/lib/engine/safe-fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Competitor study: finds the competitor's packaging in the open product databases and checks each photo
// (n8n workflow "G09 Find competitor packaging"). The customer then picks one or uploads their own.
export function POST(request: Request) {
  return handle(async () => {
    const u = await user(request);
    const b = await body(request);
    const brand = typeof b.brand === "string" ? b.brand.trim() : "";
    const product = typeof b.product === "string" ? b.product.trim() : "";
    if (brand.length < 2 || brand.length > 60) throw new StudyError("Enter the competitor's brand name (up to 60 characters).");
    if (product.length > 80) throw new StudyError("Keep the product name to 80 characters.");
    const market = typeof b.market === "string" ? b.market.slice(0, 8) : "PAK";
    const out = await runFindCompetitor({ brand, product, category: typeof b.category === "string" ? b.category.slice(0, 40) : "other", country: locale(market).name },
      { study_id: "", owner_uid: u.uid, owner_email: u.email });
    // Each photo address is signed, so the download route only fetches what this search returned.
    return { ...out, candidates: out.candidates.map(c => ({ ...c, sig: signUrl(c.image), thumb_sig: signUrl(c.thumb) })) };
  });
}
