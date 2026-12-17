// Minimal local executor for the generated ShelfNotes workflows (testing only).
// Runs Code, IF, Respond and (optionally) HTTP Request nodes the way n8n does
// for these linear graphs, so the generated Code nodes can be tested without
// an n8n server. Used by scripts/n8n/sim-e2e.ts.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function expr(src, $json) {
  const m = /^=\{\{([\s\S]*)\}\}$/.exec(src.trim());
  if (!m) return src;
  return new Function("$json", `return (${m[1]});`)($json);
}

export async function runWorkflow(wf, body, { http } = {}) {
  const byName = Object.fromEntries(wf.nodes.map(n => [n.name, n]));
  const outputs = {};
  const ref = name => {
    const items = outputs[name];
    if (!items) throw new Error(`node ${name} has not run`);
    return { all: () => items, first: () => items[0] };
  };
  let response = null;
  async function exec(name, items) {
    const node = byName[name];
    const t = node.type.split(".").pop();
    let outs = [];
    if (t === "webhook") outs = [items];
    else if (t === "code") {
      try {
        const fn = new AsyncFunction("$input", "$", node.parameters.jsCode);
        const res = await fn({ all: () => items, first: () => items[0] }, ref);
        outs = [res.map(r => ({ json: JSON.parse(JSON.stringify(r.json)) }))];
      } catch (e) {
        if (node.onError !== "continueErrorOutput") throw e;
        outs = [[], [{ json: { error: e.message } }]];
      }
    } else if (t === "if") {
      const cond = node.parameters.conditions.conditions[0].leftValue;
      const yes = [], no = [];
      for (const it of items) (expr(cond, it.json) ? yes : no).push(it);
      outs = [yes, no];
    } else if (t === "wait") {
      outs = [items];
    } else if (t === "httpRequest") {
      if (!http) throw new Error(`HTTP node ${name} reached in simulation without an http handler`);
      // SIM_FAIL_RATE makes first attempts fail like an overloaded provider, to exercise the retry path.
      const failRate = Number(process.env.SIM_FAIL_RATE ?? 0), first = !name.startsWith("Retry: ");
      outs = [await Promise.all(items.map(it => first && Math.random() < failRate
        ? { json: { error: { message: '502 - "The system is currently experiencing high demand"' } } }
        : http(node.parameters.url, JSON.parse(expr(node.parameters.jsonBody, it.json)))))];
    } else if (t === "respondToWebhook") {
      if (!response) response = { status: node.parameters.options?.responseCode ?? 200, body: expr(node.parameters.responseBody, items[0]?.json ?? {}) };
      return;
    } else throw new Error("unsupported node " + t);
    outputs[name] = outs[0];
    const conns = wf.connections[name]?.main ?? [];
    for (let o = 0; o < conns.length; o++) {
      if (!outs[o]?.length) continue;
      for (const c of conns[o]) await exec(c.node, outs[o]);
    }
  }
  await exec("Webhook", [{ json: { body, headers: {} } }]);
  if (!response) throw new Error(`${wf.name}: no Respond node was reached`);
  return response;
}
