"""Generate n8n/shelfnotes-v2-llm-batch.json: the LLM batch executor used by
src/lib/engine/llm.ts (chatBatch) when N8N_LLM_BATCH_WEBHOOK_URL is set.

Contract
  POST {model, requests: [{index, body}]}   header X-ShelfNotes-Key
  ->   {results: [{index, ok, content, error, usage}]}

Each request body is a complete OpenRouter chat-completions payload built by
the engine (the agent prompts and strict JSON schemas stay in the app; n8n is
the fan-out executor with batching, retries and per-request error capture).
"""
import json, uuid, pathlib

def node(name, typ, ver, pos, params, creds=None, **extra):
    n = {"parameters": params, "type": typ, "typeVersion": ver, "position": pos, "id": str(uuid.uuid4()), "name": name}
    if creds: n["credentials"] = creds
    n.update(extra)
    return n

SPLIT = r"""
const body = $input.first().json.body ?? {};
const reqs = Array.isArray(body.requests) ? body.requests : [];
if (!reqs.length || reqs.length > 64) {
  return [{ json: { __invalid: true, error: 'requests must be an array of 1-64 items' } }];
}
return reqs.map(r => ({ json: { index: r.index, body: { ...r.body, model: r.body?.model ?? body.model } } }));
"""

COLLECT = r"""
const reqs = $('Split Requests').all();
const out = $input.all().map((it, i) => {
  const index = reqs[i]?.json.index ?? i;
  const res = it.json;
  const b = res.body ?? res;
  const status = Number(res.statusCode ?? 200);
  if (res.error || b?.error || status >= 400) {
    const msg = b?.error?.message ?? res.error?.message ?? ('HTTP ' + status);
    return { index, ok: false, content: null, error: String(msg).slice(0, 300), usage: null };
  }
  const content = b?.choices?.[0]?.message?.content ?? null;
  return { index, ok: content != null, content, error: content == null ? 'empty response' : null, usage: b?.usage ?? null };
});
return [{ json: { results: out } }];
"""

nodes = [
    node("Webhook", "n8n-nodes-base.webhook", 2, [0, 0],
         {"httpMethod": "POST", "path": "shelfnotes-v2-llm-batch", "authentication": "headerAuth", "responseMode": "responseNode", "options": {}},
         {"httpHeaderAuth": {"id": "REPLACE_WITH_SHELFNOTES_HEADER_AUTH_ID", "name": "ShelfNotes Webhook (X-ShelfNotes-Key)"}},
         webhookId=str(uuid.uuid4())),
    node("Split Requests", "n8n-nodes-base.code", 2, [220, 0], {"jsCode": SPLIT.strip()}),
    node("Valid?", "n8n-nodes-base.if", 2.2, [440, 0], {
        "conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 2},
                       "conditions": [{"id": str(uuid.uuid4()), "leftValue": "={{ $json.__invalid === true }}", "rightValue": True,
                                       "operator": {"type": "boolean", "operation": "notEquals"}}], "combinator": "and"},
        "options": {}}),
    node("Respond Invalid", "n8n-nodes-base.respondToWebhook", 1.1, [660, 160],
         {"respondWith": "json", "responseBody": "={{ { error: $json.error } }}", "options": {"responseCode": 400}}),
    node("OpenRouter Chat", "n8n-nodes-base.httpRequest", 4.2, [660, -40], {
        "method": "POST", "url": "https://openrouter.ai/api/v1/chat/completions",
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}",
        "options": {"batching": {"batch": {"batchSize": 8, "batchInterval": 200}},
                    "response": {"response": {"fullResponse": True, "neverError": True}},
                    "timeout": 120000}},
        {"httpHeaderAuth": {"id": "REPLACE_WITH_OPENROUTER_HEADER_AUTH_ID", "name": "ShelfNotes OpenRouter (Authorization)"}},
        retryOnFail=True, maxTries=3, waitBetweenTries=2000, onError="continueRegularOutput"),
    node("Collect Results", "n8n-nodes-base.code", 2, [880, -40], {"jsCode": COLLECT.strip()}),
    node("Respond", "n8n-nodes-base.respondToWebhook", 1.1, [1100, -40],
         {"respondWith": "json", "responseBody": "={{ $json }}", "options": {"responseCode": 200}}),
]
conn = lambda *targets: {"main": [[{"node": t, "type": "main", "index": 0} for t in targets]]}
connections = {
    "Webhook": conn("Split Requests"),
    "Split Requests": conn("Valid?"),
    "Valid?": {"main": [[{"node": "OpenRouter Chat", "type": "main", "index": 0}], [{"node": "Respond Invalid", "type": "main", "index": 0}]]},
    "OpenRouter Chat": conn("Collect Results"),
    "Collect Results": conn("Respond"),
}
wf = {"name": "ShelfNotes v2 - LLM batch executor", "nodes": nodes, "connections": connections,
      "settings": {"executionOrder": "v1", "saveDataSuccessExecution": "none", "saveDataErrorExecution": "all"}}
out = pathlib.Path(__file__).resolve().parents[2] / "n8n" / "shelfnotes-v2-llm-batch.json"
out.write_text(json.dumps(wf, indent=2) + "\n")
print(out)
