import Link from "next/link";
import { BrainCircuit, FilePlus2, Pin, Search, Sparkles } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { searchMemory } from "@/server/domain/memory/search";
import { embeddingsProvider } from "@/server/ai/embeddings";
import { filesEnabled } from "@/server/domain/memory/files";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { CaptureBox } from "@/components/memory/capture-box";
import { TypeIcon } from "@/components/memory/type-icon";
import { EmptyState, Tag, inputCls } from "@/components/finance/ui";
import { TYPE_LABEL, type MemType } from "@/lib/memory/detect";
import { dateBR } from "@/lib/format";
import { dayOf } from "@/lib/tz";
import { cn } from "@/lib/utils";
import { indexPendingAction, organizeAction, uploadAction } from "./actions";

export const metadata = { title: "Memória" };
export const dynamic = "force-dynamic";

const FILTERS: { k: string; label: string; type?: MemType }[] = [
  { k: "", label: "Tudo" }, { k: "caixa", label: "Caixa de entrada" }, { k: "IDEA", label: "Ideias", type: "IDEA" }, { k: "LINK", label: "Links", type: "LINK" },
  { k: "SNIPPET", label: "Códigos", type: "SNIPPET" }, { k: "PROMPT", label: "Prompts", type: "PROMPT" }, { k: "SUMMARY", label: "Resumos", type: "SUMMARY" },
  { k: "GLOSSARY", label: "Glossário", type: "GLOSSARY" }, { k: "VOICE", label: "Voz", type: "VOICE" }, { k: "DOCUMENT", label: "Arquivos", type: "DOCUMENT" }, { k: "NOTE", label: "Notas", type: "NOTE" },
];

export default async function Memoria({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const sp = await searchParams;
  const { userId, timezone } = await currentUser();
  const filter = FILTERS.find((x) => x.k === (sp.f ?? "")) ?? FILTERS[0];
  const q = (sp.q ?? "").trim().slice(0, 300);
  const [counts, inboxCount, tags, pending, total] = await Promise.all([
    db.note.groupBy({ by: ["type"], where: { userId, deletedAt: null }, _count: true }),
    db.note.count({ where: { userId, deletedAt: null, inInbox: true } }),
    db.$queryRaw<{ name: string; n: bigint }[]>`SELECT t.name, count(*) AS n FROM tags t JOIN note_tags nt ON nt.tag_id = t.id JOIN notes n ON n.id = nt.note_id WHERE t.user_id = ${userId} AND n.deleted_at IS NULL GROUP BY t.name ORDER BY n DESC, t.name LIMIT 24`,
    db.note.count({ where: { userId, deletedAt: null, embeddingStatus: { in: ["PENDING", "FAILED"] } } }),
    db.note.count({ where: { userId, deletedAt: null } }),
  ]);
  const semanticOn = Boolean(embeddingsProvider());
  const inbox = filter.k === "caixa";
  const { hits, semantic } = inbox && !q
    ? { semantic: false, hits: (await db.note.findMany({ where: { userId, deletedAt: null, inInbox: true }, orderBy: { createdAt: "desc" }, take: 60, include: { tags: { include: { tag: true } } } })).map((n) => ({ id: n.id, title: n.title, type: n.type as MemType, url: n.url, updatedAt: n.updatedAt, isPinned: n.isPinned, tags: n.tags.map((t) => t.tag.name), project: null, passage: [{ t: n.content.slice(0, 220), hit: false }], via: [] as ("texto" | "significado")[] })) }
    : await searchMemory(userId, q, { type: filter.type, limit: q ? 20 : 60 });
  const count = (t?: MemType) => (t ? counts.find((c) => c.type === t)?._count ?? 0 : total);

  return (
    <div className="space-y-5">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Módulo E</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Memória</h1>
        <p className="mt-1 text-sm text-slate-400">Seu segundo cérebro: ideias, links, códigos, prompts, estudos e arquivos, tudo buscável.</p>
      </header>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <CaptureBox />
        <Card title="Arquivo" icon={<FilePlus2 className="size-4" />}>
          {filesEnabled() ? (
            <ActionForm action={uploadAction} className="space-y-2">
              <input name="file" type="file" required accept=".pdf,.txt,.md,.csv,.png,.jpg,.jpeg,.webp" aria-label="Arquivo" className={`${inputCls} h-auto py-2 text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-neon/15 file:px-2 file:py-1 file:text-cyan-100`} />
              <SubmitButton size="sm" pendingText="Lendo arquivo...">Guardar arquivo</SubmitButton>
              <p className="text-[11px] text-slate-500">PDF, TXT, MD, CSV ou imagem, até 10 MB. O texto do PDF entra na busca; imagens são lidas pela IA (com a chave de IA ligada).</p>
            </ActionForm>
          ) : <p className="text-sm text-slate-400">Para enviar arquivos em produção, configure o Vercel Blob (<code>BLOB_READ_WRITE_TOKEN</code>).</p>}
        </Card>
      </div>

      <form role="search" className="flex gap-2">
        {filter.k && <input type="hidden" name="f" value={filter.k} />}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <input name="q" defaultValue={q} placeholder="Buscar ou perguntar: “o que eu anotei sobre objeção de preço?”  ·  #etiqueta filtra" aria-label="Buscar na memória" className={`${inputCls} h-11 pl-9`} />
        </div>
        <button className="h-11 rounded-xl border border-neon/40 px-4 text-sm text-white hover:bg-neon/10">Buscar</button>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1", semanticOn ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-line text-slate-400")}>
          <BrainCircuit className="size-3.5" />{semanticOn ? "Busca por significado ligada" : "Busca por significado desligada: falta a chave de IA (OPENAI_API_KEY). Busca por texto funcionando."}
        </span>
        {semanticOn && pending > 0 && (
          <ActionForm action={indexPendingAction} className="inline-flex items-center gap-2"><span className="text-slate-400">{pending} nota(s) aguardando preparo</span><SubmitButton size="sm" variant="ghost" pendingText="Preparando...">Preparar agora</SubmitButton></ActionForm>
        )}
      </div>

      <nav aria-label="Tipos" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {FILTERS.map((x) => {
          const n = x.k === "caixa" ? inboxCount : count(x.type);
          if (x.k && x.k !== "caixa" && n === 0 && x.k !== filter.k) return null;
          return <Link key={x.k} href={`/memoria${x.k ? `?f=${x.k}` : ""}${q ? `${x.k ? "&" : "?"}q=${encodeURIComponent(q)}` : ""}`} aria-current={x.k === filter.k ? "page" : undefined}
            className={cn("whitespace-nowrap rounded-xl border px-3 py-1.5 text-sm", x.k === filter.k ? "border-neon/40 bg-neon/10 text-white" : "border-line text-slate-400 hover:text-white", x.k === "caixa" && inboxCount > 0 && x.k !== filter.k && "border-amber-400/40 text-amber-100")}>{x.label} <span className="text-slate-500">{n}</span></Link>;
        })}
      </nav>

      {tags.length > 0 && !q && (
        <div className="flex flex-wrap gap-1.5">{tags.map((t) => <Link key={t.name} href={`/memoria?q=${encodeURIComponent("#" + t.name)}`} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-slate-300 hover:border-neon/40 hover:text-white">#{t.name} <span className="text-slate-500">{String(t.n)}</span></Link>)}</div>
      )}

      {q && (
        <p className="text-sm text-slate-400">{hits.length ? `${hits.length} resultado(s) para “${q}”` : `Nada encontrado para “${q}”.`}{semantic ? " · por texto e por significado" : " · por texto"}. Os trechos abaixo são as fontes. <Link href={`/assistente?q=${encodeURIComponent(q)}`} className="text-neon hover:underline">Perguntar ao Cortex</Link> responde por escrito citando essas fontes.</p>
      )}

      {hits.length === 0 && !q ? (
        <EmptyState>{inbox ? "Caixa de entrada vazia: tudo organizado." : "Nada guardado ainda. Use a captura rápida acima: escreva, cole um link ou dite por voz."}</EmptyState>
      ) : (
        <ol className={cn("grid gap-3", !q && "md:grid-cols-2 2xl:grid-cols-3")}>
          {hits.map((h, i) => (
            <li key={h.id} className="glass flex min-w-0 flex-col rounded-2xl p-4">
              <div className="flex items-start gap-2">
                {q && <span className="mt-0.5 font-mono text-xs text-neon">[{i + 1}]</span>}
                <TypeIcon type={h.type} className="mt-0.5 size-4" />
                <Link href={`/memoria/${h.id}`} className="min-w-0 flex-1 truncate font-medium text-white hover:text-neon">{h.title}</Link>
                {h.isPinned && <Pin className="size-3.5 text-neon" aria-label="fixada" />}
              </div>
              <p className={cn("mt-2 line-clamp-4 break-words text-sm text-slate-400", (h.type === "SNIPPET" || h.type === "PROMPT") && "font-mono text-xs text-cyan-100/80")}>
                {h.passage.map((s, k) => s.hit ? <mark key={k} className="rounded bg-neon/25 px-0.5 text-white">{s.t}</mark> : <span key={k}>{s.t}</span>)}
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 text-[11px] text-slate-500">
                <span>{TYPE_LABEL[h.type]}</span><span>·</span><span>{dateBR(dayOf(h.updatedAt, timezone))}</span>
                {h.project && <Tag tone="cyan">{h.project}</Tag>}
                {h.tags.slice(0, 4).map((t) => <Link key={t} href={`/memoria?q=${encodeURIComponent("#" + t)}`} className="text-slate-400 hover:text-neon">#{t}</Link>)}
                {h.via.includes("significado") && <span className="inline-flex items-center gap-1 text-violet-300"><Sparkles className="size-3" />por significado</span>}
                {h.url && <a href={h.url} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto truncate text-sky-300 hover:underline">{new URL(h.url).hostname.replace(/^www\./, "")}</a>}
              </div>
              {inbox && (
                <form action={organizeAction} className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                  <input type="hidden" name="id" value={h.id} />
                  <select name="type" defaultValue={h.type} aria-label="Tipo" className={`${inputCls} h-8 w-auto text-xs`}>{(["IDEA", "NOTE", "LINK", "SNIPPET", "PROMPT", "SUMMARY", "GLOSSARY", "VOICE", "DECISION", "LEARNING"] as MemType[]).map((k) => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}</select>
                  <input name="tags" defaultValue={h.tags.join(", ")} placeholder="etiquetas" aria-label="Etiquetas" className={`${inputCls} h-8 min-w-0 flex-1 text-xs`} />
                  <button className="h-8 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 text-xs text-emerald-200 hover:bg-emerald-500/20">Organizar</button>
                </form>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
