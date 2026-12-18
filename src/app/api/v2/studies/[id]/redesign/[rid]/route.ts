import { handle, user } from "@/lib/engine/api";
import { testRedesign } from "@/lib/engine/redesign";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// "Test this redesign": launches the next version straight away with the study's own settings.
export function POST(request: Request, { params }: { params: Promise<{ id: string; rid: string }> }) {
  return handle(async () => {
    const p = await params;
    return testRedesign(p.id, p.rid, await user(request));
  }, 201);
}
