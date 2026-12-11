import "server-only";
import { AuthError, requireAuthenticatedUser, type AuthenticatedUser } from "@/lib/auth-server";
import { randomUUID } from "node:crypto";
import { PipelineError } from "@/lib/ai-pipeline";
import { N8nWebhookError } from "@/lib/n8n-client";
import { maxImageDataUrlBytes, StudyError } from "@/lib/study-store";
import type { DesignInput, PersonaInput, VariantId } from "@/types/study";

export async function studyResponse(action: () => Promise<unknown>, status = 200) {
  const json = (body: unknown, code: number) =>
    Response.json(body, { status: code, headers: { "Cache-Control": "no-store" } });

  try {
    return json(await action(), status);
  } catch (error) {
    if (error instanceof StudyError || error instanceof PipelineError || error instanceof AuthError || error instanceof N8nWebhookError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "ShelfNotes could not complete the request." }, 500);
  }
}

export function founderResponse(request: Request, action: (user: AuthenticatedUser) => Promise<unknown>, status = 200) {
  return studyResponse(async () => action(await requireAuthenticatedUser(request)), status);
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new StudyError("Expected a JSON object.", 400);
  }
  return value as Record<string, unknown>;
}

export async function studyBody(request: Request, maxBytes = 3 * maxImageDataUrlBytes + 64 * 1024) {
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

export function readVariant(value: unknown): VariantId {
  return value === "B" || value === "C" ? value : "A";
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
  // Accept canonical brief fields and the earlier founder client payload.
  const input = {
    study_name: data.study_name === undefined ? data.title : data.study_name,
    product_category: data.product_category === undefined ? data.productCategory : data.product_category,
    intended_message: data.intended_message === undefined ? data.intendedMessage : data.intended_message,
  };
  let designs: DesignInput[] | undefined;
  if (data.variants !== undefined) {
    if (!Array.isArray(data.variants) || data.variants.length < 1 || data.variants.length > 3) {
      throw new StudyError("Upload between one and three designs.", 400);
    }
    designs = data.variants.map((value, index) => {
      const variant = object(value);
      const id = (["A", "B", "C"] as const)[index];
      if (variant.id !== id || typeof variant.image_data_url !== "string") {
        throw new StudyError("Provide designs in order with IDs A, B, and C.", 400);
      }
      return { id, label: variant.label === undefined || variant.label === "" ? "Design " + id : field(variant, "label", 80),
        image_data_url: variant.image_data_url };
    });
  }
  const image = designs?.[0].image_data_url ?? (data.image_data_url === undefined ? data.imageDataUrl : data.image_data_url);
  if (typeof image !== "string") throw new StudyError("Upload a packaging image.", 400);
  const targetInput = data.target_shopper;
  const targetShopper = typeof targetInput === "string" ? targetInput.trim() : "";
  if (targetInput !== undefined && (typeof targetInput !== "string" || targetShopper.length > 300)) {
    throw new StudyError("target_shopper must be a string of at most 300 characters.", 400);
  }
  return {
    id: data.id === undefined ? randomUUID() : studyId(data.id),
    brief: {
      title: input.study_name === undefined || input.study_name === "" ? "Untitled study" : field(input, "study_name", 80),
      productCategory: field(input, "product_category", 120),
      intendedMessage: field(input, "intended_message", 500),
      imageDataUrl: image, personas,
      ...(targetShopper ? { target_shopper: targetShopper } : {}),
      ...(designs ? { designs } : {}),
    },
  };
}
