// Pure model-layer pieces with no environment access: shared by the app and
// the n8n Code nodes (see scripts/n8n/build.mjs).
export class LlmError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export interface Usage { calls: number; prompt_tokens: number; completion_tokens: number; embed_tokens: number; cost_usd: number }
export const emptyUsage = (): Usage => ({ calls: 0, prompt_tokens: 0, completion_tokens: 0, embed_tokens: 0, cost_usd: 0 });
export function addUsage(a: Usage, b: Usage): Usage {
  return { calls: a.calls + b.calls, prompt_tokens: a.prompt_tokens + b.prompt_tokens, completion_tokens: a.completion_tokens + b.completion_tokens,
    embed_tokens: a.embed_tokens + b.embed_tokens, cost_usd: Math.round((a.cost_usd + b.cost_usd) * 1e6) / 1e6 };
}

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };
export interface ChatRequest {
  system: string;
  user: string;
  images?: { url: string; detail?: "low" | "high" | "auto"; label?: string }[];
  schemaName?: string;
  schema?: object; // JSON schema for structured output
  seed?: number;
  maxTokens?: number;
  mock?: () => unknown; // used in mock mode
}

export type BatchResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** The OpenRouter chat-completions body for one request (vision + strict JSON schema). */
export function openRouterBody(req: ChatRequest, model: string): Record<string, unknown> {
  const content: Part[] = [{ type: "text", text: req.user }];
  for (const im of req.images ?? []) {
    // A label written right before its image ("Option 2:") so the model cannot miscount which picture is which.
    if (im.label) content.push({ type: "text", text: im.label });
    content.push({ type: "image_url", image_url: { url: im.url, ...(im.detail ? { detail: im.detail } : {}) } });
  }
  return {
    model,
    messages: [{ role: "system", content: req.system }, { role: "user", content }],
    usage: { include: true },
    provider: { require_parameters: true },
    ...(/gpt-5/.test(model) ? { reasoning: { effort: "minimal" } } : {}),
    ...(req.seed !== undefined ? { seed: req.seed } : {}),
    max_completion_tokens: req.maxTokens ?? 2500,
    response_format: req.schema
      ? { type: "json_schema", json_schema: { name: req.schemaName ?? "response", strict: true, schema: req.schema } }
      : { type: "json_object" },
  };
}

export function parseJson<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t) as T; } catch {
    const s = t.indexOf("{"), e = t.lastIndexOf("}");
    if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)) as T; } catch { /* fallthrough */ } }
    throw new LlmError("Model returned invalid JSON.");
  }
}

// Hashed bag-of-words + bigrams; crude but semantically monotone for testing.
export function mockEmbed(text: string): number[] {
  const v = new Array(256).fill(0);
  const words = text.toLowerCase().replace(/[^a-z0-9\s']/g, " ").split(/\s+/).filter(Boolean);
  const neg = new Set(["not", "no", "never", "don't", "wouldn't", "won't", "unlikely", "doubt"]);
  words.forEach((w, i) => {
    const toks = [w, i > 0 ? words[i - 1] + "_" + w : ""];
    for (const t of toks) if (t) { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; v[h % 256] += neg.has(words[i - 1]) ? -1 : 1; }
  });
  const n = Math.hypot(...v) || 1;
  return v.map(x => x / n);
}

export function cosine(a: number[], b: number[]) {
  let s = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return s / (Math.sqrt(na * nb) || 1);
}
