import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PipelineError, runStudyPipeline } from "@/lib/ai-pipeline";
import type { PersonaInput } from "@/types/study";

export const runtime = "nodejs";

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const maxImageBytes = 5 * 1024 * 1024;
const maxBodyBytes = 4 * Math.ceil(maxImageBytes / 3) + 64 * 1024;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new PipelineError("Expected a JSON object.", 400);
  }
  return value as Record<string, unknown>;
}

function field(data: Record<string, unknown>, key: string, limit: number): string {
  const value = data[key];
  if (typeof value !== "string" || !value.trim() || value.length > limit) {
    throw new PipelineError(key + " must be a nonempty string of at most " + limit + " characters.", 400);
  }
  return value.trim();
}

function parsePersonas(value: unknown): PersonaInput[] {
  if (!Array.isArray(value) || value.length !== 5) {
    throw new PipelineError("Provide exactly five personas.", 400);
  }
  const personas = value.map((item) => {
    const data = record(item);
    return {
      id: field(data, "id", 80),
      name: field(data, "name", 80),
      focus_area: field(data, "focus_area", 120),
      buying_goal: field(data, "buying_goal", 500),
      checks_first: field(data, "checks_first", 500),
      reason_for_doubt: field(data, "reason_for_doubt", 500),
    };
  });
  if (new Set(personas.map(({ id }) => id)).size !== personas.length) {
    throw new PipelineError("Persona IDs must be unique.", 400);
  }
  return personas;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBodyBytes) {
          await reader.cancel().catch(() => undefined);
          throw new PipelineError("Request body is too large.", 413);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new PipelineError("Invalid JSON request body.", 400);
  }
  return record(parsed);
}

async function parseImage(input: Record<string, unknown>) {
  if (input.imageBase64 === undefined) {
    const sample = await readFile(join(process.cwd(), "public", "assets", "after-hours.png"));
    return { imageBase64: sample.toString("base64"), mimeType: "image/png" };
  }

  const imageBase64 = input.imageBase64;
  const mimeType = input.mimeType;
  if (typeof imageBase64 !== "string" || !imageBase64 || imageBase64.length > maxBodyBytes ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
    throw new PipelineError("imageBase64 must contain raw base64 image data.", 400);
  }
  const bytes = Buffer.from(imageBase64, "base64");
  if (bytes.length > maxImageBytes) throw new PipelineError("Image exceeds 5 MiB.", 413);
  if (bytes.toString("base64").replace(/=+$/, "") !== imageBase64.replace(/=+$/, "")) {
    throw new PipelineError("Invalid base64 image encoding.", 400);
  }
  const jpeg = mimeType === "image/jpeg" && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  const png = mimeType === "image/png" && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  const webp = mimeType === "image/webp" && bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) {
    throw new PipelineError("Provide a JPEG, PNG, or WebP image matching mimeType.", 400);
  }
  if (typeof mimeType !== "string") throw new PipelineError("mimeType is required.", 400);
  return { imageBase64, mimeType };
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const localHostHeader = host !== null && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  if (process.env.NODE_ENV !== "development" || !localHosts.has(url.hostname) ||
      !localHostHeader || (origin !== null && origin !== url.origin)) {
    return json({ error: "Not found." }, 404);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Send Content-Type: application/json." }, 415);
  }
  try {
    const data = await readJson(request);
    const productCategory = field(data, "productCategory", 120);
    const intendedMessage = field(data, "intendedMessage", 500);
    const personas = parsePersonas(data.personas);
    const image = await parseImage(data);
    return json(await runStudyPipeline({ ...image, productCategory, intendedMessage, personas }));
  } catch (error) {
    if (error instanceof PipelineError) return json({ error: error.message }, error.status);
    return json({ error: "The test pipeline could not run." }, 500);
  }
}
