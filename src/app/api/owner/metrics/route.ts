import { studyResponse } from "@/lib/study-api";
import { getOwnerMetrics } from "@/lib/study-store";
import { evaluationCsv } from "@/lib/owner-metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("format") !== "csv") return studyResponse(getOwnerMetrics);
  const result = await studyResponse(getOwnerMetrics);
  if (!result.ok) return result;
  return new Response(evaluationCsv(await result.json()), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="shelfnotes-disc472-evaluation.csv"',
    },
  });
}
