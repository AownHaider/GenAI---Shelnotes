import { handle, isOwner, user } from "@/lib/engine/api";
import { StudyError } from "@/lib/engine/service";
import { ownerOverview } from "@/lib/engine/owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The owner's admin page. Anyone else gets 403, whatever they put in the address bar.
export function GET(request: Request) {
  return handle(async () => {
    const u = await user(request);
    if (!isOwner(u)) throw new StudyError("This page is only for the owner of ShelfNotes.", 403);
    const owners = (process.env.SHELFNOTES_OWNER_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
    return ownerOverview(owners);
  });
}
