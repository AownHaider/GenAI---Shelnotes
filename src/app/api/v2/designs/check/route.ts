import { body, handle, user } from "@/lib/engine/api";
import { StudyError, checkPackaging } from "@/lib/engine/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The wizard checks uploads before the review step, so a photo that is not packaging is caught early.
// Launching a study checks again on the server.
export function POST(request: Request) {
  return handle(async () => {
    const u = await user(request);
    const b = await body(request);
    const designs = Array.isArray(b.designs) ? b.designs.slice(0, 3) as { label?: unknown; image?: unknown }[] : [];
    if (!designs.length || designs.some(d => typeof d.image !== "string" || !/^data:image\/(png|jpeg|webp);base64,/.test(d.image) || d.image.length > 900_000)) throw new StudyError("Send between one and three PNG, JPEG or WebP images.");
    return { designs: await checkPackaging(designs.map(d => ({ label: typeof d.label === "string" ? d.label.slice(0, 60) : "", image: d.image as string })), typeof b.category === "string" ? b.category.slice(0, 40) : "", u) };
  });
}
