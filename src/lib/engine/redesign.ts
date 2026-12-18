// Suggested redesign: the fixes a study found ("what to fix first"), drawn onto the leading design by an
// image model through the n8n workflow "G09 Suggest redesign". The picture is a concept mock-up for the
// brand to react to, and can be tested against the current design as a new version of the study.
import { randomUUID } from "node:crypto";
import { COL, StudyError, getStudy, type StudyDoc } from "./service";
import { store } from "./store";
import { runRedesign } from "./runner";
import { addUsage } from "./llm";
import { limitMessage, type PlanId } from "./plans";

export interface RedesignDoc { id: string; created_at: string; design_id: string; design_label: string; fixes: { title: string; detail: string }[]; notes: string[]; image: string }

const MAX_STORED = 900_000; // a Firestore document holds at most 1 MB

/** Model images come back as large PNGs: store a JPEG of at most 1024 px on the long side. */
async function shrink(dataUrl: string): Promise<string> {
  try {
    const sharp = (await import("sharp")).default;
    const buf = Buffer.from(dataUrl.split(",")[1], "base64");
    for (const [side, q] of [[1024, 82], [900, 70], [768, 60]] as const) {
      const out = await sharp(buf).flatten({ background: "#ffffff" }).resize(side, side, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: q }).toBuffer();
      const url = "data:image/jpeg;base64," + out.toString("base64");
      if (url.length <= MAX_STORED) return url;
    }
  } catch { /* fall through */ }
  if (dataUrl.length <= MAX_STORED) return dataUrl;
  throw new StudyError("The suggested redesign came back too large to save. Please try again.", 502);
}

export async function listRedesigns(id: string, uid: string) {
  await getStudy(id, uid);
  const rows = await (await store()).list<RedesignDoc>(`${COL}/${id}/redesigns`, undefined, 20);
  return { redesigns: rows.map(({ _id, ...r }) => ({ ...r, id: r.id || _id })).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5) };
}

export async function suggestRedesign(id: string, user: { uid: string; email: string | null }, plan: { plan: PlanId; limits: { redesigns_per_study: number } }) {
  const db = await store();
  const doc = await getStudy(id, user.uid) as StudyDoc & { redesigns_used?: number };
  if (doc.status !== "complete") throw new StudyError("The study has not finished yet.", 409);
  if ((doc.redesigns_used ?? 0) >= plan.limits.redesigns_per_study) throw new StudyError(limitMessage(plan.plan, `${plan.limits.redesigns_per_study} suggested redesigns per study`), 402);
  const res = await db.get<{ results: { verdict?: { lead_design?: string; actions?: { title: string; detail: string }[] } } }>(`${COL}/${id}/results`, "latest");
  const v = res?.results?.verdict;
  const fixes = (v?.actions ?? []).slice(0, 3).map(a => ({ title: a.title, detail: a.detail }));
  if (!fixes.length) throw new StudyError("This study found nothing to fix first, so there is no redesign to draw.", 422);
  const designId = v?.lead_design ?? doc.config.designs[0]?.id;
  const design = await db.get<{ image: string; label: string }>(`${COL}/${id}/designs`, designId);
  if (!design?.image) throw new StudyError("The packaging image for this study was not found.", 404);
  const out = await runRedesign({
    image: design.image, product_name: doc.config.product_name, category: doc.config.category, intended_message: doc.config.intended_message,
    claims: doc.config.claims.map(c => c.text), fixes,
  }, { study_id: id, owner_uid: doc.owner_uid, owner_email: doc.owner_email });
  const rec: RedesignDoc = {
    id: randomUUID(), created_at: new Date().toISOString(), design_id: designId,
    design_label: doc.config.designs.find(d => d.id === designId)?.label ?? design.label ?? "Design A",
    fixes, notes: out.notes, image: await shrink(out.image),
  };
  await db.set(`${COL}/${id}/redesigns`, rec.id, rec);
  const fresh = await getStudy(id, user.uid) as StudyDoc & { redesigns_used?: number };
  await db.merge(COL, id, { usage: addUsage(fresh.usage, out.usage), redesigns_used: (fresh.redesigns_used ?? 0) + 1 });
  return rec;
}
