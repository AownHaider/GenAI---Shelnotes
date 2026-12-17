// Model layer: OpenRouter chat (vision) + embeddings, with a deterministic mock
// (SHELFNOTES_MOCK_LLM=1) so the whole pipeline can be exercised without spend.
import { LlmError, openRouterBody, parseJson, mockEmbed, type ChatRequest, type Usage, type BatchResult } from "./llm-pure";
export * from "./llm-pure";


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
  // With n8n configured, the model key lives in n8n's credential, not in this app.
  const n8n = !!process.env.N8N_BASE_URL?.trim() && !!(process.env.SHELFNOTES_N8N_SECRET?.trim() || process.env.N8N_WEBHOOK_SECRET?.trim());
  return c.mock ? "mock" : c.key || n8n ? "live" : "unconfigured";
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
  const body = openRouterBody(req, cfg.model);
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



// ---------------------------------------------------------------------------
// Batch execution with bounded concurrency (used by the validation script).
// Study steps go through src/lib/engine/runner.ts instead.
// ---------------------------------------------------------------------------
export async function chatBatch<T>(reqs: ChatRequest[], usage: Usage, concurrency = 8): Promise<BatchResult<T>[]> {
  if (!reqs.length) return [];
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
