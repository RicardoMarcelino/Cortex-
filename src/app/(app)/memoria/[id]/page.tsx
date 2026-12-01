import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink, Pin, Trash2 } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { relatedNotes } from "@/server/domain/memory/search";
import { embeddingsProvider } from "@/server/ai/embeddings";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Tag } from "@/components/finance/ui";
import { NoteBody } from "@/components/memory/note-body";
import { NoteForm } from "@/components/memory/note-form";
import { TypeIcon } from "@/components/memory/type-icon";
import { TYPE_LABEL, type MemType } from "@/lib/memory/detect";
import { wikiLinks } from "@/lib/memory/text";
import { dateBR } from "@/lib/format";
import { dayOf } from "@/lib/tz";
import { pinAction, trashNoteAction, updateNoteAction } from "../actions";

export const metadata = { title: "Nota" };
export const dynamic = "force-dynamic";

export default async function Nota({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ editar?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { userId, timezone } = await currentUser();
  const n = await db.note.findFirst({ where: { id, userId, deletedAt: null }, include: { tags: { include: { tag: true } }, project: { select: { name: true, slug: true } }, _count: { select: { chunks: true } } } });
  if (!n) notFound();
  const type = n.type as MemType;
  const titles = wikiLinks(n.content);
  const [targets, related, projects] = await Promise.all([
    titles.length ? db.note.findMany({ where: { userId, deletedAt: null, OR: titles.map((t) => ({ title: { equals: t, mode: "insensitive" as const } })) }, select: { id: true, title: true } }) : [],
    relatedNotes(userId, n.id),
    db.project.findMany({ where: { userId, deletedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const linkMap = new Map(targets.map((t) => [t.title.toLowerCase(), t.id]));
  const editing = sp.editar === "1" || !n.content.trim();
  const status = n.embeddingStatus === "READY" ? "pronta para busca por texto e por significado" : embeddingsProvider() ? (n.embeddingStatus === "FAILED" ? "falha ao preparar a busca por significado (tenta de novo na Memória)" : "aguardando preparo da busca por significado") : "pronta para busca por texto";

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link href="/memoria" className="text-sm text-neon">← Memória</Link>
      <header className="flex flex-wrap items-start gap-3">
        <TypeIcon type={type} className="mt-2 size-5" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-semibold tracking-tight text-white sm:text-3xl">{n.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            {TYPE_LABEL[type]}{n.language ? ` · ${n.language}` : ""} · criada em {dateBR(dayOf(n.createdAt, timezone), { day: "2-digit", month: "short", year: "numeric" })}
            {n.inInbox && <Tag tone="amber">na caixa de entrada</Tag>}{n.isDemo && <Tag tone="amber">demo</Tag>}
            {n.project && <Link href={`/projetos/${n.project.slug}`}><Tag tone="cyan">{n.project.name}</Tag></Link>}
          </p>
          {n.tags.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5">{n.tags.map((t) => <Link key={t.tagId} href={`/memoria?q=${encodeURIComponent("#" + t.tag.name)}`} className="rounded-full border border-line px-2 py-0.5 text-xs text-slate-300 hover:border-neon/40">#{t.tag.name}</Link>)}</p>}
        </div>
        <div className="flex items-center gap-1">
          <form action={pinAction}><input type="hidden" name="id" value={n.id} /><ConfirmSubmit title={n.isPinned ? "Desafixar" : "Fixar no topo"} className={n.isPinned ? "text-neon" : "text-slate-400 hover:text-white"}><Pin className="size-4" /></ConfirmSubmit></form>
          <Link href={editing ? `/memoria/${n.id}` : `/memoria/${n.id}?editar=1`} className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-200 hover:border-neon/40">{editing ? "Ver" : "Editar"}</Link>
        </div>
      </header>

      {n.url && <a href={n.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-2 break-all rounded-xl border border-line px-3 py-2 text-sm text-sky-300 hover:border-sky-400/40"><ExternalLink className="size-4 shrink-0" />{n.url}</a>}
      {n.fileKey && (
        <Card title="Arquivo" action={<a href={`/api/memoria/arquivo/${n.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-xs text-neon"><Download className="size-3.5" />Abrir</a>}>
          {n.mimeType?.startsWith("image/") ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/memoria/arquivo/${n.id}`} alt={n.title} className="max-h-[60vh] rounded-xl border border-line" />
          ) : <p className="text-sm text-slate-400">{n.sourceRef} · {n.sizeBytes ? `${(n.sizeBytes / 1024).toFixed(0)} KB` : ""} · {n.content ? `${n.content.length.toLocaleString("pt-BR")} caracteres de texto extraídos para a busca` : "sem texto extraído"}</p>}
        </Card>
      )}

      {editing ? (
        <Card title="Editar"><NoteForm action={updateNoteAction} submit="Salvar nota" projects={projects} n={{ id: n.id, type: n.type, title: n.title, content: n.content, url: n.url, language: n.language, sourceRef: n.sourceRef, projectId: n.projectId, tags: n.tags.map((t) => t.tag.name), isPinned: n.isPinned, inInbox: n.inInbox }} /></Card>
      ) : (
        <Card title={type === "GLOSSARY" ? "Definição" : type === "SUMMARY" ? "Resumo" : "Conteúdo"}>
          {n.sourceRef && !n.fileKey && <p className="mb-3 text-xs text-slate-500">Fonte: {n.sourceRef}</p>}
          <NoteBody type={type} content={n.fileKey && n.content.length > 4000 ? n.content.slice(0, 4000) + "\n\n… (texto completo no arquivo)" : n.content} language={n.language} linkMap={linkMap} />
        </Card>
      )}

      <Card title="Conexões">
        {related.length === 0 ? <EmptyState>Nenhuma conexão ainda. Escreva [[Título de outra nota]] no texto ou use as mesmas etiquetas.</EmptyState> : (
          <ul className="divide-y divide-line">{related.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-2 text-sm"><TypeIcon type={r.type} /><Link href={`/memoria/${r.id}`} className="min-w-0 flex-1 truncate text-slate-200 hover:text-neon">{r.title}</Link><span className="text-xs text-slate-500">{r.why}</span></li>
          ))}</ul>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <span>Busca: {status} · {n._count.chunks} trecho(s).</span>
        <form action={trashNoteAction}><input type="hidden" name="id" value={n.id} />
          <ConfirmSubmit message={`Enviar "${n.title}" para a lixeira?${n.fileKey ? " O arquivo anexado será apagado." : ""}`} className="h-9 border border-rose-400/30 px-3 text-sm text-rose-200 hover:bg-rose-500/10"><Trash2 className="size-4" />Lixeira</ConfirmSubmit></form>
      </div>
    </div>
  );
}
