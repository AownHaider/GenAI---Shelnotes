import { body, handle, user } from "@/lib/engine/api";
import { StudyError } from "@/lib/engine/service";
import { fetchPublicImage, signedOk } from "@/lib/engine/safe-fetch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Downloads the competitor photo the customer picked and returns it as a JPEG data URL the wizard uses like an
// upload. Only addresses signed by the search route are accepted, and they must resolve to public https hosts.
export function POST(request: Request) {
  return handle(async () => {
    await user(request);
    const b = await body(request);
    const url = typeof b.url === "string" ? b.url.trim().slice(0, 2000) : "";
    if (!url || !signedOk(url, b.sig)) throw new StudyError("That image address is not one we can use. Search again and pick a photo.", 400);
    let buf: Buffer;
    try { buf = await fetchPublicImage(url); }
    catch { throw new StudyError("The competitor's photo could not be downloaded. Try another one, or upload it yourself.", 502); }
    const sharp = (await import("sharp")).default;
    const meta = await sharp(buf).metadata().catch(() => null);
    if (meta?.width && meta?.height && Math.max(meta.width, meta.height) < 300) throw new StudyError("That photo is too small to test. Pick another one, or upload it yourself.", 422);
    try {
      const out = await sharp(buf).rotate().flatten({ background: "#ffffff" }).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      return { image: "data:image/jpeg;base64," + out.toString("base64") };
    } catch { throw new StudyError("That photo could not be read. Try another one, or upload it yourself.", 422); }
  });
}
