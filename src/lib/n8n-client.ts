import "server-only";
import { getN8nEnv } from "@/lib/env";

export class N8nWebhookError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const n8nModel = "openai/gpt-5-nano";

export async function callNn8nWebhook<TResponse>(url: string, payload: object, timeoutMs: number): Promise<TResponse> {
  const { secret } = getN8nEnv();
  if (!secret) throw new N8nWebhookError("Configure N8N_WEBHOOK_SECRET to use the n8n webhook.", 503);
  const endpoint = URL.parse(url);
  if (!endpoint || !["https:", "http:"].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
    throw new N8nWebhookError("The configured n8n webhook URL is invalid.", 503);
  }
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", cache: "no-store", signal,
      headers: { "Content-Type": "application/json", "X-ShelfNotes-Key": secret },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new N8nWebhookError(`The n8n webhook returned HTTP ${response.status}.`, 502);
    }
    try {
      return await response.json() as TResponse;
    } catch (error) {
      if (signal.aborted) throw error;
      throw new N8nWebhookError("The n8n webhook returned invalid JSON.", 502);
    }
  } catch (error) {
    if (error instanceof N8nWebhookError) throw error;
    if (signal.aborted) throw new N8nWebhookError("The n8n webhook timed out.", 504);
    throw new N8nWebhookError("ShelfNotes could not reach the configured n8n webhook.", 502);
  }
}
