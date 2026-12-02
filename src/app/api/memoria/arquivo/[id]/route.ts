import { auth } from "@/auth";
import { db } from "@/server/db";
import { readFileBytes } from "@/server/domain/memory/files";
import { isId } from "@/lib/ids";

export const dynamic = "force-dynamic";

/** Entrega o arquivo só para o dono, sem cache público. Imagens e PDF abrem no navegador; o resto baixa. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Não autorizado", { status: 401 });
  const { id } = await params;
  if (!isId(id)) return new Response("Não encontrado", { status: 404 });
  const n = await db.note.findFirst({ where: { id, userId: session.user.id, deletedAt: null, fileKey: { not: null } }, select: { fileKey: true, mimeType: true, sourceRef: true, title: true } });
  if (!n?.fileKey) return new Response("Não encontrado", { status: 404 });
  const bytes = await readFileBytes(n.fileKey);
  if (!bytes) return new Response("Não encontrado", { status: 404 });
  const mime = n.mimeType ?? "application/octet-stream";
  const inline = mime === "application/pdf" || mime.startsWith("image/");
  const name = (n.sourceRef || n.title).replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "arquivo";
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": mime, "content-length": String(bytes.length), "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      ...(mime.startsWith("image/") ? { "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
    },
  });
}
