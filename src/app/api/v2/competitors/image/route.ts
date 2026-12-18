import { body, handle, user } from "@/lib/engine/api";
import { StudyError } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fetches the competitor photo the customer picked, from the open product databases only, and returns it as
// a JPEG data URL the wizard can use like an upload. Only those image hosts are fetched, so this cannot be
// pointed at other addresses.
const ALLOWED = /^https:\/\/(images|static)\.open(food|beauty|products)facts\.org\/images\/products\/[\w/.-]+\.(jpg|jpeg|png|webp)$/i;

export function POST(request: Request) {
  return handle(async () => {
    await user(request);
    const b = await body(request);
    const url = typeof b.url === "string" ? b.url.trim() : "";
    if (!ALLOWED.test(url)) throw new StudyError("That image address is not one we can use.", 400);
    const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000), headers: { "User-Agent": "ShelfNotes-research/1.0" } }).catch(() => null);
    if (!res?.ok) throw new StudyError("The competitor's photo could not be downloaded. Try another one, or upload it yourself.", 502);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 10_000_000) throw new StudyError("That photo is too large. Try another one, or upload it yourself.", 413);
    const sharp = (await import("sharp")).default;
    const out = await sharp(buf).rotate().flatten({ background: "#ffffff" }).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    return { image: "data:image/jpeg;base64," + out.toString("base64") };
  });
}
