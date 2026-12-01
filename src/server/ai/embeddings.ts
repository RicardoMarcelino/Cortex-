import "server-only";
import { createHash } from "node:crypto";
import { terms } from "@/lib/memory/text";

/**
 * Representações de significado (embeddings) dos trechos da memória.
 * - OPENAI_API_KEY → text-embedding-3-small (1536 dimensões), chamada só do servidor.
 * - EMBEDDINGS_PROVIDER=fake → SOMENTE para testes: vetor determinístico por palavras, sem rede.
 * Sem nenhum dos dois, a busca por significado fica desligada e a Memória usa a busca por texto.
 */
export const DIMS = 1536;

export function embeddingsProvider(): { id: string; model: string } | null {
  if (process.env.EMBEDDINGS_PROVIDER === "fake" && process.env.VERCEL_ENV !== "production") return { id: "fake", model: "fake-bow-1536" };
  if (process.env.OPENAI_API_KEY) return { id: "openai", model: (process.env.CORTEX_EMBEDDING_MODEL || "text-embedding-3-small").replace(/^openai:/, "") };
  return null;
}

function fakeEmbed(text: string): number[] {
  const v = new Array<number>(DIMS).fill(0);
  for (const w of terms(text)) {
    // raiz curta para "venda/vendas/vender" caírem perto
    const root = w.length > 5 ? w.slice(0, 5) : w;
    const h = createHash("sha256").update(root).digest();
    for (let k = 0; k < 4; k++) v[h.readUInt16BE(k * 2) % DIMS] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

/** Até 96 textos por chamada. Lança erro em falha: quem chama marca a nota como FAILED e tenta de novo depois. */
export async function embed(texts: string[]): Promise<number[][]> {
  const p = embeddingsProvider();
  if (!p) throw new Error("Busca por significado desligada: falta a chave de IA (OPENAI_API_KEY).");
  if (p.id === "fake") return texts.map(fakeEmbed);
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 96) {
    const r = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST", headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model: p.model, input: texts.slice(i, i + 96).map((t) => t.slice(0, 8000)), dimensions: DIMS }),
      signal: AbortSignal.timeout(20_000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Falha ao gerar embeddings (${r.status}): ${j?.error?.message ?? "sem detalhe"}`);
    out.push(...(j.data as { embedding: number[] }[]).map((d) => d.embedding));
  }
  return out;
}
