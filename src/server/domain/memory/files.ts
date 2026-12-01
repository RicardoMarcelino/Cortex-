import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Arquivos da Memória. Produção: Vercel Blob privado (BLOB_READ_WRITE_TOKEN), lido só pelo servidor
 * depois de conferir o dono. Desenvolvimento: pasta local .data/uploads (fora do git).
 * Na Vercel sem Blob configurado, o envio é recusado (o disco de lá é temporário).
 */
export const MAX_BYTES = 10 * 1024 * 1024;
export const ACCEPTED: Record<string, string> = {
  "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md", "text/csv": "csv",
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp",
};

function store(): "blob" | "local" | null {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return "blob"; // token clássico ou OIDC (projetos novos da Vercel)
  if (process.env.VERCEL) return null;
  return "local";
}
export const filesEnabled = () => store() !== null;
const LOCAL = path.join(process.cwd(), ".data", "uploads");

/** Confere o tipo pelos primeiros bytes, não só pelo que o navegador diz. */
export function sniff(bytes: Uint8Array, declared: string): string | null {
  const b = (i: number) => bytes[i];
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46) return "application/pdf";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45) return "image/webp";
  if (["text/plain", "text/markdown", "text/csv"].includes(declared)) { for (let i = 0; i < Math.min(bytes.length, 4096); i++) if (bytes[i] === 0) return null; return declared; }
  return null;
}

export async function saveFile(userId: string, bytes: Uint8Array, mime: string) {
  const s = store(); if (!s) throw new Error("Envio de arquivos desligado: conecte um Vercel Blob privado ao projeto (Storage).");
  const key = `memoria/${createHash("sha256").update(userId).digest("hex").slice(0, 16)}/${Date.now().toString(36)}-${randomBytes(8).toString("hex")}.${ACCEPTED[mime]}`;
  if (s === "blob") { const { put } = await import("@vercel/blob"); await put(key, Buffer.from(bytes), { access: "private", contentType: mime, addRandomSuffix: false }); }
  else { const p = path.join(LOCAL, key); await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, bytes); }
  return key;
}

export async function readFileBytes(key: string): Promise<Uint8Array | null> {
  if (!/^memoria\/[a-f0-9]{16}\/[a-z0-9]+-[a-f0-9]{16}\.[a-z]{2,4}$/.test(key)) return null;
  if (store() === "blob") {
    const { get } = await import("@vercel/blob");
    const r = await get(key, { access: "private" }); if (!r) return null;
    return new Uint8Array(await new Response(r.stream).arrayBuffer());
  }
  try { return new Uint8Array(await readFile(path.join(LOCAL, key))); } catch { return null; }
}

export async function deleteFile(key: string) {
  if (store() === "blob") { const { del } = await import("@vercel/blob"); await del(key).catch(() => undefined); }
  else await rm(path.join(LOCAL, key), { force: true });
}

/** Texto do arquivo para a busca: PDF (com unpdf) e textos. Imagens são lidas pela IA em notes.uploadFile (server/ai/vision.ts). */
export async function extractText(bytes: Uint8Array, mime: string): Promise<string> {
  if (mime === "application/pdf") {
    const { extractText: pdf, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await pdf(doc, { mergePages: true });
    return (Array.isArray(text) ? text.join("\n") : text).replace(/[ \t]+\n/g, "\n").slice(0, 400_000);
  }
  if (mime.startsWith("text/")) return new TextDecoder("utf-8", { fatal: false }).decode(bytes).slice(0, 400_000);
  return "";
}
