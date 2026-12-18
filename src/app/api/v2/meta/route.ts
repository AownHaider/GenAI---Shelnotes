import { handle } from "@/lib/engine/api";
import { PLANS } from "@/lib/engine/plans";
import { CATEGORIES, VALUES } from "@/lib/engine/categories";
import { CHANNELS } from "@/lib/engine/persona";
import { OBJECTIVES, WIZARD_OBJECTIVES } from "@/lib/engine/service";
import { MARKET_CODES, getMarket } from "@/lib/engine/markets";
import { priceBounds } from "@/lib/engine/locale";
import { llmConfig, llmMode } from "@/lib/engine/llm";
import { CONSTRUCTS } from "@/lib/engine/ssr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return handle(async () => ({
    llm_mode: llmMode(), model: llmConfig().model, embed_model: llmConfig().embedModel,
    markets: MARKET_CODES.map(c => { const m = getMarket(c); return { code: c, name: m.name, currency: m.currency, price_min: priceBounds(c).min, price_max: priceBounds(c).max, n: m.source.used_n, k: m.segmentation.k, census: Object.keys(m.calibration.margins).length > 0, segments: m.segments.map(s => ({ name: s.name, share: s.share })) }; }),
    categories: Object.values(CATEGORIES).map(c => ({ id: c.id, label: c.label, examples: c.examples, involvement: c.involvement, benefits: c.benefits })),
    channels: Object.entries(CHANNELS).map(([id, c]) => ({ id, label: c.label })),
    objectives: WIZARD_OBJECTIVES.map(id => ({ id, label: OBJECTIVES[id] })),
    objective_labels: OBJECTIVES,
    plans: { free: PLANS.free, pro: PLANS.pro },
    values: VALUES, constructs: Object.fromEntries(Object.entries(CONSTRUCTS).map(([k, v]) => [k, { label: v.label, question: v.question }])),
  }));
}
