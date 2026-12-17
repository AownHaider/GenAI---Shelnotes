// Model layer: OpenRouter chat (vision) + embeddings, with a deterministic mock
// (SHELFNOTES_MOCK_LLM=1) so the whole pipeline can be exercised without spend.
export class LlmError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export interface Usage { calls: number; prompt_tokens: number; completion_tokens: number; embed_tokens: number; cost_usd: number }
export const emptyUsage = (): Usage => ({ calls: 0, prompt_tokens: 0, completion_tokens: 0, embed_tokens: 0, cost_usd: 0 });
export function addUsage(a: Usage, b: Usage): Usage {
  return { calls: a.calls + b.calls, prompt_tokens: a.prompt_tokens + b.prompt_tokens, completion_tokens: a.completion_tokens + b.completion_tokens,
    embed_tokens: a.embed_tokens + b.embed_tokens, cost_usd: Math.round((a.cost_usd + b.cost_usd) * 1e6) / 1e6 };
}

export function llmConfig() {
  const key = process.env.OPENROUTER_API_KEY?.trim() || undefined;
  return {
    key,
    mock: process.env.SHELFNOTES_MOCK_LLM === "1",
    model: process.env.SHELFNOTES_AGENT_MODEL?.trim() || process.env.OPENROUTER_MODEL?.trim() || "openai/gpt-5-nano",
    embedModel: process.env.SHELFNOTES_EMBED_MODEL?.trim() || "openai/text-embedding-3-small",
  };
}

export function llmMode(): "live" | "mock" | "unconfigured" {
  const c = llmConfig();
  return c.mock ? "mock" : c.key ? "live" : "unconfigured";
}

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };
export interface ChatRequest {
  system: string;
  user: string;
  images?: { url: string; detail?: "low" | "high" | "auto" }[];
  schemaName?: string;
  schema?: object; // JSON schema for structured output
  seed?: number;
  maxTokens?: number;
  mock?: () => unknown; // used in mock mode
}

export async function chatJson<T>(req: ChatRequest, usage: Usage, timeoutMs = 90_000): Promise<T> {
  const cfg = llmConfig();
  if (cfg.mock) {
    usage.calls++;
    usage.prompt_tokens += Math.round((req.system.length + req.user.length) / 4) + (req.images?.length ?? 0) * 300;
    usage.completion_tokens += 350;
    if (!req.mock) throw new LlmError("No mock available for this call.", 500);
    return req.mock() as T;
  }
  if (!cfg.key) throw new LlmError("Live AI is not configured: set OPENROUTER_API_KEY (or SHELFNOTES_MOCK_LLM=1 for demo data).", 503);
  const content: Part[] = [{ type: "text", text: req.user }];
  for (const im of req.images ?? []) content.push({ type: "image_url", image_url: { url: im.url, ...(im.detail ? { detail: im.detail } : {}) } });
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [{ role: "system", content: req.system }, { role: "user", content }],
    usage: { include: true },
    provider: { require_parameters: true },
    ...(/gpt-5/.test(cfg.model) ? { reasoning: { effort: "minimal" } } : {}),
    ...(req.seed !== undefined ? { seed: req.seed } : {}),
    max_completion_tokens: req.maxTokens ?? 2500,
    response_format: req.schema
      ? { type: "json_schema", json_schema: { name: req.schemaName ?? "response", strict: true, schema: req.schema } }
      : { type: "json_object" },
  };
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST", signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json", "X-Title": "ShelfNotes" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null) as null | {
        choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
        error?: { message?: string };
      };
      if (!res.ok || !data) {
        if (res.status === 429 || res.status >= 500) { await sleep(800 * (attempt + 1)); lastErr = new LlmError(`OpenRouter HTTP ${res.status}`); continue; }
        throw new LlmError(`OpenRouter HTTP ${res.status}: ${data?.error?.message?.slice(0, 200) ?? "no body"}`, res.status === 402 ? 402 : 502);
      }
      usage.calls++;
      usage.prompt_tokens += data.usage?.prompt_tokens ?? 0;
      usage.completion_tokens += data.usage?.completion_tokens ?? 0;
      usage.cost_usd += data.usage?.cost ?? 0;
      const text = data.choices?.[0]?.message?.content ?? "";
      return parseJson<T>(text);
    } catch (e) {
      lastErr = e;
      if (e instanceof LlmError && e.status !== 502) throw e;
      await sleep(600 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new LlmError("Model call failed.");
}

function parseJson<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t) as T; } catch {
    const s = t.indexOf("{"), e = t.lastIndexOf("}");
    if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)) as T; } catch { /* fallthrough */ } }
    throw new LlmError("Model returned invalid JSON.");
  }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Embeddings
// ---------------------------------------------------------------------------
const embedCache = new Map<string, number[]>();

export async function embed(texts: string[], usage: Usage): Promise<number[][]> {
  const cfg = llmConfig();
  const out: (number[] | null)[] = texts.map(t => embedCache.get(cfg.embedModel + "|" + t) ?? null);
  const todo = [...new Set(texts.filter((t, i) => !out[i]))];
  if (todo.length) {
    let vecs: number[][];
    if (cfg.mock) {
      vecs = todo.map(mockEmbed);
      usage.embed_tokens += todo.reduce((s, t) => s + Math.ceil(t.length / 4), 0);
    } else {
      if (!cfg.key) throw new LlmError("Embeddings need OPENROUTER_API_KEY.", 503);
      vecs = [];
      for (let i = 0; i < todo.length; i += 96) {
        const chunk = todo.slice(i, i + 96);
        let got: number[][] | null = null;
        for (let attempt = 0; attempt < 3 && !got; attempt++) {
          const res = await fetch("https://openrouter.ai/api/v1/embeddings", {
            method: "POST", signal: AbortSignal.timeout(60_000),
            headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ model: cfg.embedModel, input: chunk }),
          }).catch(() => null);
          const data = res ? await res.json().catch(() => null) as null | { data?: { embedding: number[]; index: number }[]; usage?: { prompt_tokens?: number; cost?: number } } : null;
          if (res?.ok && data?.data) {
            got = data.data.sort((a, b) => a.index - b.index).map(d => d.embedding);
            usage.embed_tokens += data.usage?.prompt_tokens ?? 0;
            usage.cost_usd += data.usage?.cost ?? (data.usage?.prompt_tokens ?? 0) * 0.02 / 1e6;
          } else await sleep(700 * (attempt + 1));
        }
        if (!got) throw new LlmError("Embedding request failed.");
        vecs.push(...got);
      }
    }
    todo.forEach((t, i) => embedCache.set(cfg.embedModel + "|" + t, vecs[i]));
  }
  return texts.map(t => embedCache.get(cfg.embedModel + "|" + t)!);
}

// Hashed bag-of-words + bigrams; crude but semantically monotone for testing.
function mockEmbed(text: string): number[] {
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

// ---------------------------------------------------------------------------
// Batch execution: via the n8n "parallel LLM executor" workflow when configured
// (N8N_LLM_BATCH_WEBHOOK_URL), else directly with bounded concurrency.
// ---------------------------------------------------------------------------
export type BatchResult<T> = { ok: true; value: T } | { ok: false; error: string };

export async function chatBatch<T>(reqs: ChatRequest[], usage: Usage, concurrency = 8): Promise<BatchResult<T>[]> {
  if (!reqs.length) return [];
  const cfg = llmConfig();
  const n8nUrl = process.env.N8N_LLM_BATCH_WEBHOOK_URL?.trim();
  if (!cfg.mock && n8nUrl) return viaN8n<T>(n8nUrl, reqs, usage);
  const out: BatchResult<T>[] = new Array(reqs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, reqs.length) }, async () => {
    while (next < reqs.length) {
      const i = next++;
      try { out[i] = { ok: true, value: await chatJson<T>(reqs[i], usage) }; }
      catch (e) { out[i] = { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "failed" }; }
    }
  }));
  return out;
}

async function viaN8n<T>(url: string, reqs: ChatRequest[], usage: Usage): Promise<BatchResult<T>[]> {
  const cfg = llmConfig();
  const secret = process.env.N8N_WEBHOOK_SECRET?.trim();
  const payload = {
    model: cfg.model,
    requests: reqs.map((r, i) => ({
      index: i,
      body: {
        model: cfg.model,
        messages: [{ role: "system", content: r.system }, { role: "user", content: [{ type: "text", text: r.user }, ...(r.images ?? []).map(im => ({ type: "image_url", image_url: { url: im.url, ...(im.detail ? { detail: im.detail } : {}) } }))] }],
        usage: { include: true }, provider: { require_parameters: true },
        ...(/gpt-5/.test(cfg.model) ? { reasoning: { effort: "minimal" } } : {}),
        ...(r.seed !== undefined ? { seed: r.seed } : {}),
        max_completion_tokens: r.maxTokens ?? 2500,
        response_format: r.schema ? { type: "json_schema", json_schema: { name: r.schemaName ?? "response", strict: true, schema: r.schema } } : { type: "json_object" },
      },
    })),
  };
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(240_000),
    headers: { "Content-Type": "application/json", ...(secret ? { "X-ShelfNotes-Key": secret } : {}) }, body: JSON.stringify(payload) });
  if (!res.ok) throw new LlmError(`n8n executor returned HTTP ${res.status}`);
  const data = await res.json() as { results?: { index: number; ok?: boolean; content?: string; error?: string; usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number } }[] };
  const out: BatchResult<T>[] = reqs.map(() => ({ ok: false, error: "missing from n8n response" }));
  for (const r of data.results ?? []) {
    usage.calls++;
    usage.prompt_tokens += r.usage?.prompt_tokens ?? 0;
    usage.completion_tokens += r.usage?.completion_tokens ?? 0;
    usage.cost_usd += r.usage?.cost ?? 0;
    if (r.ok === false || typeof r.content !== "string") { out[r.index] = { ok: false, error: r.error ?? "n8n call failed" }; continue; }
    try { out[r.index] = { ok: true, value: parseJson<T>(r.content) }; } catch { out[r.index] = { ok: false, error: "invalid JSON from model" }; }
  }
  return out;
}
