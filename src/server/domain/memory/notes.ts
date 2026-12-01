import "server-only";
import { readImage } from "@/server/ai/vision";
import { createHash } from "node:crypto";
import { db } from "@/server/db";
import { record, type Tx } from "@/server/domain/finance/common";
import { embed, embeddingsProvider } from "@/server/ai/embeddings";
import { writeEmbedding } from "./vectors";
import { linkMeta } from "./link-meta";
import { ACCEPTED, MAX_BYTES, deleteFile, extractText, saveFile, sniff } from "./files";
import { detectCapture, type MemType } from "@/lib/memory/detect";
import { normalizeTag, suggestTags } from "@/lib/memory/tags";
import { chunkText } from "@/lib/memory/text";

export class MemoryError extends Error {}

export type NoteInput = {
  type: MemType; title: string; content: string; url: string | null; language: string | null; sourceRef: string | null;
  projectId: string | null; tags: string[]; isPinned: boolean; inInbox: boolean;
};

async function checkProject(tx: Tx, userId: string, projectId: string | null) {
  if (projectId && !(await tx.project.findFirst({ where: { id: projectId, userId, deletedAt: null }, select: { id: true } }))) throw new MemoryError("Projeto não encontrado.");
}

function cleanUrl(u: string | null) {
  if (!u) return null;
  try { const x = new URL(u.trim()); if (!["http:", "https:"].includes(x.protocol)) throw 0; return x.toString(); } catch { throw new MemoryError("Link inválido. Use um endereço completo, começando com https://"); }
}

export async function setTags(tx: Tx, userId: string, noteId: string, names: string[]) {
  const clean = [...new Set(names.map(normalizeTag).filter(Boolean))].slice(0, 12);
  await tx.noteTag.deleteMany({ where: { noteId } });
  for (const name of clean) {
    const tag = await tx.tag.upsert({ where: { userId_name: { userId, name } }, create: { userId, name }, update: {} });
    await tx.noteTag.create({ data: { noteId, tagId: tag.id } });
  }
  return clean;
}

const fields = (i: NoteInput) => ({
  type: i.type, title: i.title.trim().slice(0, 200) || "Sem título", content: i.content.slice(0, 400_000), url: cleanUrl(i.url),
  language: i.language?.slice(0, 30) || null, sourceRef: i.sourceRef?.slice(0, 500) || null, projectId: i.projectId, isPinned: i.isPinned, inInbox: i.inInbox,
});

export async function createNote(userId: string, i: NoteInput, extra: { fileKey?: string; mimeType?: string; sizeBytes?: number } = {}) {
  const note = await db.$transaction(async (tx) => {
    await checkProject(tx, userId, i.projectId);
    const n = await tx.note.create({ data: { userId, ...fields(i), ...extra } });
    await setTags(tx, userId, n.id, i.tags);
    await record(tx, userId, "note.created", "Note", n.id, { type: n.type, title: n.title });
    return n;
  });
  await indexNote(note.id).catch(() => undefined);
  return note;
}

async function owned(tx: Tx, userId: string, id: string) {
  const n = await tx.note.findFirst({ where: { id, userId, deletedAt: null } });
  if (!n) throw new MemoryError("Nota não encontrada.");
  return n;
}

export async function updateNote(userId: string, id: string, i: NoteInput) {
  const note = await db.$transaction(async (tx) => {
    const before = await owned(tx, userId, id);
    await checkProject(tx, userId, i.projectId);
    const n = await tx.note.update({ where: { id }, data: fields(i) });
    await setTags(tx, userId, id, i.tags);
    await record(tx, userId, "note.updated", "Note", id, { title: n.title, type: n.type }, { title: before.title, type: before.type });
    return n;
  });
  await indexNote(note.id).catch(() => undefined);
  return note;
}

/** Captura rápida: entende o texto, sugere etiquetas, busca título do link e guarda na caixa de entrada. */
export async function capture(userId: string, raw: string, opts: { voice?: boolean; projectId?: string | null } = {}) {
  const text = raw.trim();
  if (!text) throw new MemoryError("Escreva ou dite alguma coisa para guardar.");
  if (text.length > 50_000) throw new MemoryError("Texto muito longo para a captura rápida (máximo 50 mil caracteres).");
  const d = detectCapture(text);
  let title = d.title; let content = d.content;
  if (d.type === "LINK" && d.url) {
    const meta = await linkMeta(d.url).catch(() => null);
    if (meta?.title && (title === "Sem título" || title === new URL(d.url).hostname.replace(/^www\./, ""))) title = meta.title;
    if (meta?.description && !content.includes(meta.description)) content = `${content}\n\n${meta.description}`.trim();
  }
  const type: MemType = opts.voice && d.type !== "LINK" && d.type !== "SNIPPET" ? "VOICE" : d.type;
  return createNote(userId, { type, title, content, url: d.url, language: d.language, sourceRef: null, projectId: opts.projectId ?? null, tags: suggestTags(text, d.url, d.language), isPinned: false, inInbox: true });
}

/** Organizar item da caixa de entrada: confirma tipo e etiquetas e tira da caixa. */
export async function organize(userId: string, id: string, type: MemType, tags: string[]) {
  await db.$transaction(async (tx) => {
    await owned(tx, userId, id);
    await tx.note.update({ where: { id }, data: { type, inInbox: false } });
    await setTags(tx, userId, id, tags);
    await record(tx, userId, "note.organized", "Note", id, { type, tags });
  });
}

export async function togglePin(userId: string, id: string) {
  await db.$transaction(async (tx) => { const n = await owned(tx, userId, id); await tx.note.update({ where: { id }, data: { isPinned: !n.isPinned } }); });
}

/** Lixeira: a nota some das buscas. O arquivo, se houver, é apagado do armazenamento. */
export async function trashNote(userId: string, id: string) {
  const n = await db.$transaction(async (tx) => {
    const n = await owned(tx, userId, id);
    await tx.note.update({ where: { id }, data: { deletedAt: new Date(), fileKey: null } });
    await tx.noteChunk.deleteMany({ where: { noteId: id } });
    await record(tx, userId, "note.deleted", "Note", id, { title: n.title, type: n.type, hadFile: Boolean(n.fileKey) });
    return n;
  });
  if (n.fileKey) await deleteFile(n.fileKey);
}

/**
 * Prepara a nota para a busca: divide em trechos e, se houver chave de IA, gera os vetores de significado.
 * Só refaz quando o texto muda (hash do conteúdo).
 */
export async function indexNote(noteId: string) {
  const n = await db.note.findUniqueOrThrow({ where: { id: noteId } });
  const p = embeddingsProvider();
  const text = [n.title, n.sourceRef, n.content, n.url].filter(Boolean).join("\n\n");
  const hash = createHash("sha256").update(`${p?.model ?? "none"}\n${text}`).digest("hex");
  if (n.contentHash === hash && (n.embeddingStatus === "READY" || !p)) return;
  const pieces = chunkText(text);
  await db.$transaction(async (tx) => {
    await tx.noteChunk.deleteMany({ where: { noteId } });
    if (pieces.length) await tx.noteChunk.createMany({ data: pieces.map((content, chunkIndex) => ({ userId: n.userId, noteId, chunkIndex, content, tokenCount: Math.ceil(content.length / 4) })) });
  });
  if (!p) { await db.note.update({ where: { id: noteId }, data: { contentHash: hash, embeddingStatus: "PENDING", embeddingModel: null } }); return; }
  try {
    const chunks = await db.noteChunk.findMany({ where: { noteId }, orderBy: { chunkIndex: "asc" }, select: { id: true, content: true } });
    const vectors = await embed(chunks.map((c) => c.content));
    for (const [k, c] of chunks.entries()) await writeEmbedding(c.id, vectors[k]);
    await db.note.update({ where: { id: noteId }, data: { contentHash: hash, embeddingStatus: "READY", embeddingModel: p.model } });
  } catch (e) {
    await db.note.update({ where: { id: noteId }, data: { contentHash: null, embeddingStatus: "FAILED" } });
    throw e;
  }
}

/** Indexa o que ficou pendente (ex.: notas criadas antes da chave de IA ser configurada). */
export async function indexPending(userId: string, limit = 50) {
  const ids = await db.note.findMany({ where: { userId, deletedAt: null, embeddingStatus: { in: ["PENDING", "FAILED"] } }, select: { id: true }, take: limit, orderBy: { updatedAt: "desc" } });
  let ok = 0, failed = 0;
  for (const { id } of ids) { try { await indexNote(id); ok++; } catch { failed++; } }
  return { ok, failed, remaining: await db.note.count({ where: { userId, deletedAt: null, embeddingStatus: { in: ["PENDING", "FAILED"] } } }) };
}

/** Envio de arquivo: confere tamanho e tipo real, guarda, extrai o texto e cria a nota. */
export async function uploadFile(userId: string, file: { name: string; type: string; bytes: Uint8Array }, projectId: string | null) {
  if (file.bytes.length === 0) throw new MemoryError("Arquivo vazio.");
  if (file.bytes.length > MAX_BYTES) throw new MemoryError("Arquivo maior que 10 MB.");
  const declared = file.type || (file.name.endsWith(".md") ? "text/markdown" : file.name.endsWith(".csv") ? "text/csv" : file.name.endsWith(".txt") ? "text/plain" : "");
  const mime = sniff(file.bytes, declared);
  if (!mime || !ACCEPTED[mime]) throw new MemoryError("Tipo de arquivo não aceito. Use PDF, TXT, MD, CSV, PNG, JPG ou WEBP.");
  let text = "";
  try { text = await extractText(file.bytes, mime); } catch { throw new MemoryError("Não consegui ler o texto deste PDF. Ele pode estar protegido ou ser só imagem."); }
  // imagens: a IA lê o texto visível (quando houver chave de IA), para a imagem entrar na busca
  if (!text && mime.startsWith("image/")) text = await readImage(file.bytes, mime);
  const key = await saveFile(userId, file.bytes, mime);
  const title = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").slice(0, 200) || "Arquivo";
  try {
    return await createNote(userId, { type: "DOCUMENT", title, content: text, url: null, language: null, sourceRef: file.name.slice(0, 200), projectId, tags: suggestTags(text.slice(0, 20_000), null, null), isPinned: false, inInbox: false }, { fileKey: key, mimeType: mime, sizeBytes: file.bytes.length });
  } catch (e) { await deleteFile(key); throw e; }
}
