import "server-only";
import { db } from "@/server/db";
import { embed, embeddingsProvider } from "@/server/ai/embeddings";
import { nearest } from "./vectors";
import { excerpt, fuseRanks, terms, wikiLinks, type Segment } from "@/lib/memory/text";
import type { MemType } from "@/lib/memory/detect";

export type SearchHit = {
  id: string; title: string; type: MemType; url: string | null; updatedAt: Date; isPinned: boolean; tags: string[]; project: string | null;
  passage: Segment[]; via: ("texto" | "significado")[];
};

const NOTE_SELECT = { id: true, title: true, type: true, url: true, content: true, updatedAt: true, isPinned: true, tags: { select: { tag: { select: { name: true } } } }, project: { select: { name: true } } } as const;

/**
 * Busca na memória: por texto (português, com raízes e prefixos) e, quando há chave de IA, por significado.
 * As duas listas são combinadas (RRF). Cada resultado traz o trecho que respondeu, para citar a fonte.
 * "#etiqueta" na busca filtra por etiqueta.
 */
export async function searchMemory(userId: string, raw: string, opts: { type?: MemType; limit?: number } = {}) {
  const limit = opts.limit ?? 20;
  const tagFilter = [...raw.matchAll(/#([\p{L}\p{N}_-]{2,40})/gu)].map((m) => m[1].toLowerCase());
  const q = raw.replace(/#[\p{L}\p{N}_-]{2,40}/gu, " ").trim();
  const words = terms(q).filter((w) => /^[a-z0-9]+$/.test(w)).slice(0, 12);
  const baseWhere = { userId, deletedAt: null, ...(opts.type ? { type: opts.type } : {}), ...(tagFilter.length ? { tags: { some: { tag: { name: { in: tagFilter } } } } } : {}) };

  if (!words.length) {
    const notes = await db.note.findMany({ where: baseWhere, orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }], take: limit, select: NOTE_SELECT });
    return { semantic: false, hits: notes.map((n) => toHit(n, [], [])) };
  }

  const allowed = tagFilter.length || opts.type ? new Set((await db.note.findMany({ where: baseWhere, select: { id: true } })).map((n) => n.id)) : null;
  const prefix = words.map((w) => `${w}:*`).join(" & ");
  // sem acento dos dois lados: "objecao" acha "objeção"; prefixo: "vend" acha "vendas"
  const textRows = await db.$queryRaw<{ id: string; rank: number }[]>`
    SELECT id,
      ts_rank(to_tsvector('portuguese', coalesce(title, '') || ' ' || coalesce(content, '')), websearch_to_tsquery('portuguese', ${q}))
      + CASE WHEN translate(lower(title), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') LIKE ${"%" + words.join(" ") + "%"} THEN 0.5 ELSE 0 END AS rank
    FROM notes
    WHERE user_id = ${userId} AND deleted_at IS NULL AND (
      to_tsvector('portuguese', coalesce(title, '') || ' ' || coalesce(content, '')) @@ websearch_to_tsquery('portuguese', ${q})
      OR to_tsvector('simple', translate(lower(coalesce(title, '') || ' ' || coalesce(content, '') || ' ' || coalesce(url, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')) @@ to_tsquery('simple', ${prefix})
    )
    ORDER BY rank DESC, updated_at DESC LIMIT 60`;
  const textIds = textRows.map((r) => r.id).filter((id) => !allowed || allowed.has(id));

  let vecIds: string[] = []; const vecPassage = new Map<string, string>(); let semantic = false;
  if (embeddingsProvider()) {
    try {
      const [v] = await embed([q]);
      const hits = await nearest(userId, v, 40);
      semantic = true;
      for (const h of hits) {
        if (h.score < 0.25 || (allowed && !allowed.has(h.noteId)) || vecPassage.has(h.noteId)) continue;
        vecPassage.set(h.noteId, h.content); vecIds.push(h.noteId);
      }
    } catch { vecIds = []; }
  }

  const fused = [...fuseRanks([textIds, vecIds]).entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
  const notes = await db.note.findMany({ where: { id: { in: fused }, userId, deletedAt: null }, select: NOTE_SELECT });
  const byId = new Map(notes.map((n) => [n.id, n]));
  const hits = fused.map((id) => byId.get(id)).filter(Boolean).map((n) => {
    const via: SearchHit["via"] = [];
    if (textIds.includes(n!.id)) via.push("texto");
    if (vecIds.includes(n!.id)) via.push("significado");
    const src = textIds.includes(n!.id) ? n!.content || n!.title : vecPassage.get(n!.id) ?? n!.content;
    // o trecho mostra onde a busca bateu: no conteúdo, ou no título quando só ele respondeu
    let passage = excerpt(src || n!.title, q);
    if (!passage.some((x) => x.hit)) { const t = excerpt(n!.title, q); if (t.some((x) => x.hit)) passage = [...t, { t: " — ", hit: false }, ...passage]; }
    return toHit(n!, passage, via);
  });
  return { semantic, hits };
}

function toHit(n: { id: string; title: string; type: string; url: string | null; content: string; updatedAt: Date; isPinned: boolean; tags: { tag: { name: string } }[]; project: { name: string } | null }, passage: Segment[], via: SearchHit["via"]): SearchHit {
  return { id: n.id, title: n.title, type: n.type as MemType, url: n.url, updatedAt: n.updatedAt, isPinned: n.isPinned, tags: n.tags.map((t) => t.tag.name), project: n.project?.name ?? null, passage: passage.length ? passage : [{ t: n.content.slice(0, 200), hit: false }], via };
}

export type Related = { id: string; title: string; type: MemType; why: string };

/** Conexões de uma nota: [[ligações]] para outras, quem liga para ela, etiquetas em comum e (com IA) significado parecido. */
export async function relatedNotes(userId: string, noteId: string): Promise<Related[]> {
  const n = await db.note.findFirstOrThrow({ where: { id: noteId, userId }, include: { tags: { select: { tagId: true, tag: { select: { name: true } } } } } });
  const out = new Map<string, Related>();
  const linked = wikiLinks(n.content);
  if (linked.length) for (const t of await db.note.findMany({ where: { userId, deletedAt: null, id: { not: noteId }, OR: linked.map((title) => ({ title: { equals: title, mode: "insensitive" as const } })) }, select: { id: true, title: true, type: true } })) out.set(t.id, { ...t, type: t.type as MemType, why: "citada nesta nota" });
  for (const t of await db.note.findMany({ where: { userId, deletedAt: null, id: { not: noteId }, content: { contains: `[[${n.title}]]`, mode: "insensitive" } }, select: { id: true, title: true, type: true }, take: 20 })) if (!out.has(t.id)) out.set(t.id, { ...t, type: t.type as MemType, why: "cita esta nota" });
  if (n.tags.length) {
    const shared = await db.note.findMany({ where: { userId, deletedAt: null, id: { not: noteId }, tags: { some: { tagId: { in: n.tags.map((t) => t.tagId) } } } }, select: { id: true, title: true, type: true, tags: { select: { tag: { select: { name: true } } } } }, take: 30, orderBy: { updatedAt: "desc" } });
    const mine = new Set(n.tags.map((t) => t.tag.name));
    for (const s of shared.map((x) => ({ ...x, common: x.tags.map((t) => t.tag.name).filter((t) => mine.has(t)) })).sort((a, b) => b.common.length - a.common.length).slice(0, 8))
      if (!out.has(s.id)) out.set(s.id, { id: s.id, title: s.title, type: s.type as MemType, why: `etiquetas: ${s.common.map((t) => "#" + t).join(" ")}` });
  }
  if (embeddingsProvider() && n.embeddingStatus === "READY") {
    try {
      const [v] = await embed([`${n.title}\n${n.content.slice(0, 2000)}`]);
      const seen = new Set<string>();
      for (const h of await nearest(userId, v, 15, noteId)) { if (h.score < 0.3 || seen.has(h.noteId)) continue; seen.add(h.noteId); if (!out.has(h.noteId)) { const t = await db.note.findFirst({ where: { id: h.noteId, userId, deletedAt: null }, select: { id: true, title: true, type: true } }); if (t) out.set(t.id, { ...t, type: t.type as MemType, why: "assunto parecido" }); } if (seen.size >= 5) break; }
    } catch { /* sem conexões por significado agora */ }
  }
  return [...out.values()].slice(0, 12);
}
