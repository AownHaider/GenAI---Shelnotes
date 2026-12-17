import { handle } from "@/lib/engine/api";
import { MARKET_CODES, getMarket } from "@/lib/engine/markets";
import validation from "@/data/validation.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return handle(async () => ({
    markets: MARKET_CODES.map(c => { const m = getMarket(c); return { code: c, name: m.name, n: m.source.used_n, k: m.segmentation.k, ari: m.segmentation.stability_ari, sil: m.segmentation.silhouette, deff: m.calibration.design_effect, census: Object.keys(m.calibration.margins).length > 0 }; }),
    validation: (validation as { rows?: unknown[] }).rows?.length ? validation : null,
  }));
}
