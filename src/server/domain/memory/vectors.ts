import "server-only";
import { db } from "@/server/db";
import { cosine } from "@/lib/memory/text";

/**
 * Guarda e busca vetores. Em produção a coluna é `vector(1536)` do pgvector, com índice HNSW e
 * distância de cosseno no próprio banco. Num Postgres sem pgvector (ambiente de teste) a coluna é
 * `real[]` e a comparação é feita aqui, limitada aos trechos do usuário.
 */
let kind: Promise<"pgvector" | "array"> | null = null;
export function columnKind() {
  kind ??= db.$queryRaw<{ udt_name: string }[]>`SELECT udt_name FROM information_schema.columns WHERE table_name = 'note_chunks' AND column_name = 'embedding'`
    .then((r) => (r[0]?.udt_name === "vector" ? "pgvector" : "array"));
  return kind;
}

export async function writeEmbedding(chunkId: string, v: number[]) {
  const lit = v.map((x) => (Number.isFinite(x) ? x : 0).toFixed(6));
  if ((await columnKind()) === "pgvector") await db.$executeRawUnsafe(`UPDATE note_chunks SET embedding = $1::vector WHERE id = $2`, `[${lit.join(",")}]`, chunkId);
  else await db.$executeRawUnsafe(`UPDATE note_chunks SET embedding = $1::real[] WHERE id = $2`, `{${lit.join(",")}}`, chunkId);
}

export type VectorHit = { chunkId: string; noteId: string; content: string; score: number };

export async function nearest(userId: string, v: number[], limit = 20, excludeNoteId?: string): Promise<VectorHit[]> {
  if ((await columnKind()) === "pgvector") {
    const rows = await db.$queryRawUnsafe<{ id: string; note_id: string; content: string; score: number }[]>(
      `SELECT c.id, c.note_id, c.content, 1 - (c.embedding <=> $1::vector) AS score FROM note_chunks c JOIN notes n ON n.id = c.note_id
       WHERE c.user_id = $2 AND n.deleted_at IS NULL AND c.embedding IS NOT NULL AND ($4::text IS NULL OR c.note_id <> $4)
       ORDER BY c.embedding <=> $1::vector LIMIT $3`, `[${v.join(",")}]`, userId, limit, excludeNoteId ?? null);
    return rows.map((r) => ({ chunkId: r.id, noteId: r.note_id, content: r.content, score: Number(r.score) }));
  }
  const rows = await db.$queryRawUnsafe<{ id: string; note_id: string; content: string; embedding: number[] }[]>(
    `SELECT c.id, c.note_id, c.content, c.embedding FROM note_chunks c JOIN notes n ON n.id = c.note_id
     WHERE c.user_id = $1 AND n.deleted_at IS NULL AND c.embedding IS NOT NULL LIMIT 5000`, userId);
  return rows.filter((r) => r.note_id !== excludeNoteId).map((r) => ({ chunkId: r.id, noteId: r.note_id, content: r.content, score: cosine(v, r.embedding) }))
    .sort((a, b) => b.score - a.score).slice(0, limit);
}
