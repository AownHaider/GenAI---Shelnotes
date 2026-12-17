// Endpoints the n8n workflows call back on (the scheduled health check) check the same secret
// header the site sends to n8n, compared in constant time.
import { timingSafeEqual } from "node:crypto";
import { StudyError } from "./service";

export function requireN8n(request: Request) {
  const secret = process.env.SHELFNOTES_N8N_SECRET?.trim() || process.env.N8N_WEBHOOK_SECRET?.trim();
  const got = request.headers.get("x-shelfnotes-key") ?? "";
  const ok = !!secret && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret));
  if (!ok) throw new StudyError("Not allowed.", 401);
}
