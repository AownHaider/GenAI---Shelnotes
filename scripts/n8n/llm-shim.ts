// Stand-in for src/lib/engine/llm.ts inside n8n Code nodes. There is no network
// access from a Code node: embeddings are fetched by an HTTP Request node in
// between two runs of the same step. The first run records which texts the
// step needs ("record"); the second run reads the fetched vectors ("strict"),
// or uses the deterministic demo vectors ("demo").
import { LlmError, mockEmbed, type Usage } from "../../src/lib/engine/llm-pure";
export * from "../../src/lib/engine/llm-pure";

export const embedStore = { mode: "record" as "record" | "strict" | "demo", vecs: new Map<string, number[]>(), wanted: new Set<string>() };

export async function embed(texts: string[], _usage: Usage): Promise<number[][]> {
  return texts.map(t => {
    if (embedStore.mode === "record") { embedStore.wanted.add(t); return mockEmbed(t); }
    const v = embedStore.vecs.get(t);
    if (v) return v;
    if (embedStore.mode === "demo") return mockEmbed(t);
    throw new LlmError("No embedding was fetched for: " + t.slice(0, 80));
  });
}
export async function chatJson(): Promise<never> { throw new LlmError("Model calls run in HTTP Request nodes, not in Code nodes."); }
export async function chatBatch(): Promise<never> { throw new LlmError("Model calls run in HTTP Request nodes, not in Code nodes."); }
