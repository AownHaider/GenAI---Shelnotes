// Suggested redesign: the fixes a study found ("what to fix first"), drawn onto the leading design by an
// image model through the n8n workflow "G09 Suggest redesign". The picture is a concept mock-up for the
// brand to react to, and can be tested against the current design as a new version of the study.
import { randomUUID } from "node:crypto";
import { COL, StudyError, createStudy, getStudy, parseCreate, type StudyDoc } from "./service";
import { chargeStudy } from "./api";
import type { AuthenticatedUser } from "@/lib/auth-server";
import { store } from "./store";
import { runRedesign } from "./runner";
import { addUsage } from "./llm";
import { limitMessage, type PlanId, type UserDoc } from "./plans";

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

export async function suggestRedesign(id: string, user: { uid: string; email: string | null }, plan: { plan: PlanId; limits: { redesigns_per_study: number; redesigns_per_30d: number }; doc: UserDoc }) {
  const db = await store();
  const doc = await getStudy(id, user.uid) as StudyDoc & { redesigns_used?: number };
  if (doc.status !== "complete") throw new StudyError("The study has not finished yet.", 409);
  if ((doc as { redesign_test?: boolean }).redesign_test) throw new StudyError("This study already tests a suggested redesign.", 409);
  if ((doc.redesigns_used ?? 0) >= plan.limits.redesigns_per_study) throw new StudyError(limitMessage(plan.plan, `${plan.limits.redesigns_per_study} suggested redesigns per study`), 402);
  // Each image costs real money (about US$0.07), so there is also a cap per 30 days across all studies.
  const since = Date.now() - 30 * 864e5;
  const recent = (plan.doc.redesigns ?? []).filter(t => Date.parse(t) > since);
  if (recent.length >= plan.limits.redesigns_per_30d) throw new StudyError(limitMessage(plan.plan, `${plan.limits.redesigns_per_30d} suggested redesigns every 30 days`), 402);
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
  await db.merge("v2_users", user.uid, { redesigns: [...recent, rec.created_at] });
  const fresh = await getStudy(id, user.uid) as StudyDoc & { redesigns_used?: number };
  await db.merge(COL, id, { usage: addUsage(fresh.usage, out.usage), redesigns_used: (fresh.redesigns_used ?? 0) + 1 });
  return rec;
}

/**
 * "Test this redesign": a new version of the study with the same market, audience, consumers per design,
 * places, price, message and claims, testing the current design against the suggested one. Same seed, so
 * the population is drawn the same way. Counts as a study on the plan, like any other.
 */
export async function testRedesign(id: string, redesignId: string, user: AuthenticatedUser) {
  const db = await store();
  const doc = await getStudy(id, user.uid);
  if (!/^[\w-]{1,80}$/.test(redesignId)) throw new StudyError("Redesign not found.", 404);
  const rd = await db.get<RedesignDoc>(`${COL}/${id}/redesigns`, redesignId);
  if (!rd) throw new StudyError("Redesign not found.", 404);
  const cur = await db.get<{ image: string; glance_image: string | null }>(`${COL}/${id}/designs`, rd.design_id);
  if (!cur?.image) throw new StudyError("The current design image was not found.", 404);
  const sharp = (await import("sharp")).default;
  const glance = "data:image/jpeg;base64," + (await sharp(Buffer.from(rd.image.split(",")[1], "base64")).resize(220, 220, { fit: "inside" }).blur(1.2).jpeg({ quality: 70 }).toBuffer()).toString("base64");
  const c = doc.config;
  const input = parseCreate({
    title: `${doc.title.replace(/ \(redesign test\)$/, "").slice(0, 60)} (redesign test)`, objective: "pick_winner", market: c.market, product_name: c.product_name, category: c.category,
    price: c.price_shown === false ? null : c.price, price_shown: c.price_shown !== false, channel: c.channel, channels: c.channels?.length ? c.channels : [c.channel],
    intended_message: c.intended_message, claims: c.claims.map(x => x.text), competitors: c.competitors ?? [],
    designs: [{ label: "Current design", image: cur.image, glance_image: cur.glance_image ?? undefined }, { label: "Suggested redesign", image: rd.image, glance_image: glance }],
    audience: doc.audience, audience_label: doc.audience_label, n_per_design: doc.n_per_design, parent_id: id,
  });
  await chargeStudy(user, input.n_per_design ?? 60, input.designs.length);
  const st = await createStudy(input, user);
  await db.merge(COL, st.id, { redesign_test: true });
  return { ...st, redesign_test: true };
}
