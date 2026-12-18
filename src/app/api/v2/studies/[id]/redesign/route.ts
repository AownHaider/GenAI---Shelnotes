import { handle, planFor, user } from "@/lib/engine/api";
import { listRedesigns, suggestRedesign } from "@/lib/engine/redesign";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => listRedesigns((await params).id, (await user(request)).uid));
}

// Draws the study's "what to fix first" onto the leading design (n8n workflow "G09 Suggest redesign").
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const u = await user(request);
    return suggestRedesign((await params).id, u, await planFor(u));
  });
}
