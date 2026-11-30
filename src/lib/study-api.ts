import "server-only";
import { randomUUID } from "node:crypto";
import { PipelineError } from "@/lib/ai-pipeline";
import { maxImageDataUrlBytes, StudyError } from "@/lib/study-store";
import type { PersonaInput } from "@/types/study";

export async function studyResponse(action: () => Promise<unknown>, status = 200) {
  const json = (body: unknown, code: number) =>
    Response.json(body, { status: code, headers: { "Cache-Control": "no-store" } });

  try {
    return json(await action(), status);
  } catch (error) {
    if (error instanceof StudyError || error instanceof PipelineError) return json({ error: error.message }, error.status);
    return json({ error: "ShelfNotes could not complete the request." }, 500);
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new StudyError("Expected a JSON object.", 400);
  }
  return value as Record<string, unknown>;
}

export async function studyBody(request: Request, maxBytes = maxImageDataUrlBytes + 64 * 1024) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new StudyError("Send Content-Type: application/json.", 415);
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new StudyError("Request body is too large.", 413);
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
    throw new StudyError("Invalid JSON request body.", 400);
  }
  return object(parsed);
}

export function field(data: Record<string, unknown>, key: string, limit: number) {
  const value = data[key];
  if (typeof value !== "string" || !value.trim() || value.length > limit) {
    throw new StudyError(key + " must be a nonempty string of at most " + limit + " characters.", 400);
  }
  return value.trim();
}

export function studyId(value: unknown) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(value)) {
    throw new StudyError("Invalid study ID.", 400);
  }
  return value;
}

export function parseStudyBrief(data: Record<string, unknown>) {
  if (!Array.isArray(data.personas) || data.personas.length !== 5) {
    throw new StudyError("Provide exactly five personas.", 400);
  }
  const personas: PersonaInput[] = data.personas.map((value: unknown) => {
    const persona = object(value);
    return {
      id: studyId(persona.id), name: field(persona, "name", 80),
      focus_area: field(persona, "focus_area", 120), buying_goal: field(persona, "buying_goal", 500),
      checks_first: field(persona, "checks_first", 500), reason_for_doubt: field(persona, "reason_for_doubt", 500),
    };
  });
  if (new Set(personas.map(({ id }) => id)).size !== 5) throw new StudyError("Persona IDs must be unique.", 400);
  if (typeof data.imageDataUrl !== "string") throw new StudyError("Upload a packaging image.", 400);
  return {
    id: data.id === undefined ? randomUUID() : studyId(data.id),
    brief: {
      title: data.title === undefined || data.title === "" ? "Untitled study" : field(data, "title", 80),
      productCategory: field(data, "productCategory", 120), intendedMessage: field(data, "intendedMessage", 500),
      imageDataUrl: data.imageDataUrl, personas,
    },
  };
}
