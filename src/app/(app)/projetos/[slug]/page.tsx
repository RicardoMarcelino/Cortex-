import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, BookOpen, Check, ExternalLink, Flag, Plus, RotateCcw, Trash2, Users, Wallet } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { projectCards } from "@/server/domain/projects/projects";
import { projectFinance } from "@/server/domain/projects/finance";
import { occurrences } from "@/server/domain/agenda/events";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Field, Money, Stat, Tag, inputCls } from "@/components/finance/ui";
import { MonthsChart } from "@/components/finance/radar-charts";
import { HealthBadge, Progress } from "@/components/projects/health-badge";
import { TaskBoard } from "@/components/projects/task-board";
import { TaskForm } from "@/components/projects/task-form";
import { ProjectForm } from "@/components/projects/project-form";
import { CaptureBox } from "@/components/memory/capture-box";
import { TypeIcon } from "@/components/memory/type-icon";
import type { MemType } from "@/lib/memory/detect";
import { STATUS_LABEL, TASK_LABEL } from "@/lib/projects/health";
import { addDays, dateOnly, startOfDayIn } from "@/lib/tz";
import { instantToLocal } from "@/lib/agenda/time";
import { dateBR, money, weekdayShort } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  addDecisionAction, addDocumentAction, addMemberAction, createMilestoneAction, createTaskAction, deleteDecisionAction, deleteDocumentAction,
  deleteMilestoneAction, moveMilestoneAction, removeMemberAction, setProjectStatusAction, toggleMilestoneAction, trashProjectAction, updateProjectAction,
} from "../actions";

export const dynamic = "force-dynamic";

const TABS = [
  { k: "visao", label: "Visão geral" }, { k: "tarefas", label: "Tarefas" }, { k: "roadmap", label: "Roadmap" }, { k: "diario", label: "Diário" },
  { k: "documentos", label: "Documentos e equipe" }, { k: "financas", label: "Finanças" }, { k: "ajustes", label: "Ajustes" },
] as const;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: slug.replace(/-/g, " ") };
}

export default async function Projeto({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ aba?: string }> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { userId, timezone, today } = await currentUser();
  const p = await db.project.findFirst({
    where: { userId, slug, deletedAt: null },
    include: {
      tasks: { where: { deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], include: { milestone: { select: { name: true } }, assignee: { select: { name: true } } } },
      milestones: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
      decisions: { orderBy: { decidedAt: "desc" } },
      documents: { orderBy: { createdAt: "desc" } },
      members: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!p) notFound();
  const tab = TABS.find((t) => t.k === sp.aba)?.k ?? "visao";
  const card = (await projectCards(userId, timezone, today)).find((c) => c.id === p.id)!;
  const tasks = p.tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, dueDate: t.dueDate ? dateOnly(t.dueDate) : null, milestone: t.milestone?.name ?? null, milestoneId: t.milestoneId, assignee: t.assignee?.name ?? null, estimateMinutes: t.estimateMinutes, isDemo: t.isDemo }));
  const open = tasks.filter((t) => !["DONE", "CANCELED"].includes(t.status));
  const late = open.filter((t) => t.dueDate && t.dueDate < today);
  const msOpts = p.milestones.map((m) => ({ id: m.id, name: m.name }));
  const members = p.members.map((m) => ({ id: m.id, name: m.name }));

  return (
    <div className="space-y-5">
      <Link href="/projetos" className="text-sm text-neon">← Projetos</Link>
      <header className="flex flex-wrap items-start gap-3">
        <span className="mt-2 size-3.5 rounded-full" style={{ background: p.color, boxShadow: `0 0 14px ${p.color}` }} />
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-semibold tracking-tight text-white">{p.name}</h1>
          <p className="mt-1 text-sm text-slate-400">{STATUS_LABEL[p.status]} · {p.category}{p.dueDate ? ` · prazo ${dateBR(dateOnly(p.dueDate))}` : ""}{p.isDemo ? " · demo" : ""}</p>
        </div>
        <HealthBadge level={card.health.level} />
      </header>

      <nav aria-label="Seções do projeto" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TABS.map((t) => <Link key={t.k} href={`/projetos/${slug}?aba=${t.k}`} aria-current={t.k === tab ? "page" : undefined} className={cn("whitespace-nowrap rounded-xl border px-3.5 py-2 text-sm", t.k === tab ? "border-neon/40 bg-neon/10 text-white shadow-neon" : "border-line text-slate-400 hover:text-white")}>{t.label}{t.k === "tarefas" && open.length ? ` (${open.length})` : ""}</Link>)}
      </nav>

      {tab === "visao" && await Overview()}
      {tab === "tarefas" && (
        <>
          <Card title="Nova tarefa" icon={<Plus className="size-4" />}><TaskForm action={createTaskAction} projectId={p.id} slug={slug} milestones={msOpts} members={members} submit="Adicionar tarefa" /></Card>
          <TaskBoard tasks={tasks.filter((t) => t.status !== "CANCELED")} slug={slug} today={today} />
          {tasks.some((t) => t.status === "CANCELED") && <p className="text-xs text-slate-500">{tasks.filter((t) => t.status === "CANCELED").length} tarefa(s) cancelada(s) não aparecem no quadro.</p>}
        </>
      )}
      {tab === "roadmap" && <Roadmap />}
      {tab === "diario" && <Diary />}
      {tab === "documentos" && await Docs()}
      {tab === "financas" && await Finance()}
      {tab === "ajustes" && <Settings />}
    </div>
  );

  async function Overview() {
    const upcoming = (await occurrences(userId, startOfDayIn(today, timezone), startOfDayIn(addDays(today, 30), timezone))).filter((e) => e.project?.slug === slug).slice(0, 5);
    const next = [...open].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || ["URGENT", "HIGH", "MEDIUM", "LOW"].indexOf(a.priority) - ["URGENT", "HIGH", "MEDIUM", "LOW"].indexOf(b.priority)).slice(0, 6);
    return (
      <div className="space-y-5">
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="glass rounded-2xl p-4"><p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">Progresso</p><p className="tabular mt-2 font-mono text-xl font-semibold text-white">{card.progress.pct}%</p><div className="mt-2"><Progress pct={card.progress.pct} color={p!.color} label="Progresso" /></div><p className="mt-1 text-xs text-slate-500">{card.progress.done} de {card.progress.total} tarefas</p></div>
          <div className="glass rounded-2xl p-4"><p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">Em aberto</p><p className="tabular mt-2 font-mono text-xl font-semibold text-white">{open.length}</p><p className="mt-1 text-xs text-slate-500">{late.length ? <span className="text-rose-300">{late.length} atrasada(s)</span> : "nenhuma atrasada"}</p></div>
          <Stat label="Resultado" value={card.income - card.expense} tone={card.income - card.expense >= 0 ? "in" : "out"} sub={`receitas ${money(card.income)} · custos ${money(card.expense)}`} />
          <div className="glass rounded-2xl p-4"><p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">Próxima fase</p><p className="mt-2 truncate text-base font-medium text-white">{card.nextMilestone?.name ?? "—"}</p><p className="mt-1 text-xs text-slate-500">{card.nextMilestone?.dueDate ? `até ${dateBR(card.nextMilestone.dueDate)}` : "sem data"}</p></div>
        </section>
        {card.health.signals.length > 0 && (
          <ul className="space-y-1.5">{card.health.signals.map((s) => <li key={s.code} className={cn("rounded-xl border px-3 py-2 text-sm", s.tone === "red" ? "border-rose-400/30 bg-rose-500/10 text-rose-100" : s.tone === "amber" ? "border-amber-400/30 bg-amber-500/10 text-amber-100" : "border-neon/25 bg-neon/[0.06] text-cyan-50")}>{s.text}</li>)}</ul>
        )}
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Sobre o projeto" className="xl:col-span-1">
            {p!.objective && <p className="text-sm text-slate-200"><span className="text-slate-500">Objetivo: </span>{p!.objective}</p>}
            <p className="mt-2 whitespace-pre-line text-sm text-slate-400">{p!.description || "Sem descrição."}</p>
            <Link href={`/projetos/${slug}?aba=ajustes`} className="mt-3 inline-block text-xs text-neon">Editar dados do projeto</Link>
          </Card>
          <Card title="Próximos passos" className="xl:col-span-1" action={<Link href={`/projetos/${slug}?aba=tarefas`} className="text-xs text-neon">Quadro</Link>}>
            {next.length === 0 ? <EmptyState>Nenhuma tarefa em aberto.</EmptyState> : (
              <ul className="space-y-2">{next.map((t) => (
                <li key={t.id} className="flex items-center gap-2 text-sm"><span className={cn("size-2 rounded-full", t.dueDate && t.dueDate < today ? "bg-rose-400" : t.status === "BLOCKED" ? "bg-amber-400" : "bg-sky-400")} />
                  <Link href={`/projetos/${slug}/tarefa/${t.id}`} className="min-w-0 flex-1 truncate text-slate-200 hover:text-neon">{t.title}</Link>
                  <span className="text-xs text-slate-500">{t.status === "BLOCKED" ? "bloqueada" : t.dueDate ? dateBR(t.dueDate) : TASK_LABEL[t.status].toLowerCase()}</span></li>
              ))}</ul>
            )}
          </Card>
          <Card title="Agenda do projeto" className="xl:col-span-1" action={<Link href={`/agenda/evento/novo`} className="text-xs text-neon">Novo evento</Link>}>
            {upcoming.length === 0 ? <EmptyState>Nenhum compromisso ligado a este projeto nos próximos 30 dias.</EmptyState> : (
              <ul className="space-y-2">{upcoming.map((e) => { const l = instantToLocal(e.start, timezone); return (
                <li key={`${e.id}:${e.start.getTime()}`}><Link href={`/agenda/evento/${e.id}?o=${e.start.getTime()}`} className="flex items-center gap-2 text-sm hover:text-neon"><span className="w-20 shrink-0 font-mono text-xs text-slate-400">{weekdayShort(l.date)} {dateBR(l.date)}</span><span className="truncate text-slate-200">{e.title}</span><span className="ml-auto text-xs text-slate-500">{e.allDay ? "dia" : l.time}</span></Link></li>
              ); })}</ul>
            )}
          </Card>
        </div>
        {p!.decisions.length > 0 && (
          <Card title="Últimos registros do diário" action={<Link href={`/projetos/${slug}?aba=diario`} className="text-xs text-neon">Diário</Link>}>
            <ul className="space-y-2">{p!.decisions.slice(0, 3).map((d) => <li key={d.id} className="text-sm"><span className="text-slate-500">{dateBR(d.decidedAt.toISOString().slice(0, 10))} · </span><span className="text-slate-200">{d.title}</span></li>)}</ul>
          </Card>
        )}
      </div>
    );
  }

  function Roadmap() {
    const noPhase = tasks.filter((t) => !t.milestoneId && t.status !== "CANCELED");
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-400">Fases em ordem. Use <b className="text-slate-200">MVP</b> para o mínimo que precisa funcionar e <b className="text-slate-200">Melhorias futuras</b> para depois do lançamento. Cada tarefa entra numa fase pelo campo “Fase”.</p>
        {p!.milestones.length === 0 && <EmptyState>Nenhuma fase ainda. Crie a primeira abaixo.</EmptyState>}
        <ol className="space-y-3">
          {p!.milestones.map((m, i) => {
            const mt = tasks.filter((t) => t.milestoneId === m.id && t.status !== "CANCELED");
            const done = mt.filter((t) => t.status === "DONE").length; const pct = mt.length ? Math.round((done / mt.length) * 100) : 0;
            const due = m.dueDate ? dateOnly(m.dueDate) : null;
            return (
              <li key={m.id} className={cn("glass rounded-2xl p-4", m.completedAt && "opacity-70")}>
                <div className="flex flex-wrap items-center gap-2">
                  <Flag className={cn("size-4", m.completedAt ? "text-emerald-300" : "text-neon")} />
                  <span className="font-medium text-white">{i + 1}. {m.name}</span>
                  {m.completedAt ? <Tag tone="green">concluída</Tag> : due && due < today ? <Tag tone="red">atrasada</Tag> : null}
                  {due && <span className="text-xs text-slate-500">até {dateBR(due)}</span>}
                  <span className="ml-auto flex items-center gap-0.5">
                    <form action={moveMilestoneAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="dir" value="-1" /><ConfirmSubmit title="Subir" className="text-slate-400 hover:text-white"><ArrowUp className="size-3.5" /></ConfirmSubmit></form>
                    <form action={moveMilestoneAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="dir" value="1" /><ConfirmSubmit title="Descer" className="text-slate-400 hover:text-white"><ArrowDown className="size-3.5" /></ConfirmSubmit></form>
                    <form action={toggleMilestoneAction}><input type="hidden" name="id" value={m.id} /><ConfirmSubmit title={m.completedAt ? "Reabrir fase" : "Concluir fase"} message={!m.completedAt && done < mt.length ? `Ainda há ${mt.length - done} tarefa(s) em aberto nesta fase. Concluir mesmo assim?` : undefined} className="text-slate-400 hover:text-emerald-300">{m.completedAt ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5" />}</ConfirmSubmit></form>
                    <form action={deleteMilestoneAction}><input type="hidden" name="id" value={m.id} /><ConfirmSubmit title="Excluir fase" message={`Excluir a fase "${m.name}" definitivamente? As ${mt.length} tarefa(s) dela continuam no projeto, sem fase.`} className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form>
                  </span>
                </div>
                {m.description && <p className="mt-1 text-sm text-slate-400">{m.description}</p>}
                <div className="mt-3 flex items-center gap-3"><div className="flex-1"><Progress pct={pct} color={p!.color} label={`Progresso de ${m.name}`} /></div><span className="text-xs text-slate-400">{done}/{mt.length}</span></div>
                {mt.length > 0 && <ul className="mt-3 grid gap-1 sm:grid-cols-2">{mt.map((t) => <li key={t.id} className="flex items-center gap-2 text-sm"><span className={cn("size-1.5 rounded-full", t.status === "DONE" ? "bg-emerald-400" : t.status === "BLOCKED" ? "bg-amber-400" : t.status === "IN_PROGRESS" ? "bg-neon" : "bg-slate-500")} /><Link href={`/projetos/${slug}/tarefa/${t.id}`} className={cn("truncate hover:text-neon", t.status === "DONE" ? "text-slate-500 line-through" : "text-slate-200")}>{t.title}</Link></li>)}</ul>}
              </li>
            );
          })}
        </ol>
        {noPhase.length > 0 && (
          <Card title={`Sem fase (${noPhase.length})`}>
            <ul className="grid gap-1 sm:grid-cols-2">{noPhase.map((t) => <li key={t.id} className="truncate text-sm"><Link href={`/projetos/${slug}/tarefa/${t.id}`} className="text-slate-300 hover:text-neon">{t.title}</Link></li>)}</ul>
          </Card>
        )}
        <Card title="Nova fase ou marco">
          <ActionForm action={createMilestoneAction} resetOnSuccess className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <input type="hidden" name="projectId" value={p!.id} />
            <Field label="Nome" htmlFor="m-name"><input id="m-name" name="name" required maxLength={160} placeholder="Ex.: Lançamento beta" className={inputCls} /></Field>
            <Field label="Até" htmlFor="m-due"><input id="m-due" name="dueDate" type="date" className={inputCls} /></Field>
            <Field label="O que entra" htmlFor="m-desc" className="col-span-2"><input id="m-desc" name="description" maxLength={2000} className={inputCls} /></Field>
            <div className="col-span-2"><SubmitButton size="sm">Criar fase</SubmitButton></div>
          </ActionForm>
        </Card>
      </div>
    );
  }

  function Diary() {
    const kind = (t: string) => (t.startsWith("Bug resolvido: ") ? ["Bug resolvido", "red", t.slice(15)] : t.startsWith("Aprendizado: ") ? ["Aprendizado", "amber", t.slice(13)] : ["Decisão", "cyan", t]) as [string, "red" | "amber" | "cyan", string];
    return (
      <div className="space-y-4">
        <Card title="Novo registro" icon={<BookOpen className="size-4" />}>
          <ActionForm action={addDecisionAction} resetOnSuccess className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <input type="hidden" name="projectId" value={p!.id} />
            <Field label="Tipo" htmlFor="d-kind"><select id="d-kind" name="kind" className={inputCls}><option value="DECISION">Decisão técnica</option><option value="BUG">Bug resolvido</option><option value="LEARN">Aprendizado</option></select></Field>
            <Field label="Data" htmlFor="d-date"><input id="d-date" name="decidedAt" type="date" defaultValue={today} className={inputCls} /></Field>
            <Field label="O que foi decidido / o problema" htmlFor="d-title" className="col-span-2"><input id="d-title" name="title" required maxLength={180} placeholder="Ex.: Usar Postgres com pgvector" className={inputCls} /></Field>
            <Field label="Por quê / como foi resolvido" htmlFor="d-why" className="col-span-2 lg:col-span-4"><textarea id="d-why" name="rationale" rows={3} maxLength={8000} className={`${inputCls} h-auto py-2`} /></Field>
            <div className="col-span-2"><SubmitButton size="sm">Registrar</SubmitButton></div>
          </ActionForm>
        </Card>
        {p!.decisions.length === 0 ? <EmptyState>O diário guarda decisões técnicas, bugs e como foram resolvidos, e aprendizados. Daqui a seis meses você vai saber o porquê de cada escolha.</EmptyState> : (
          <ol className="space-y-3">{p!.decisions.map((d) => { const [label, tone, title] = kind(d.title); return (
            <li key={d.id} className="glass rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-2"><Tag tone={tone}>{label}</Tag><span className="text-xs text-slate-500">{dateBR(d.decidedAt.toISOString().slice(0, 10), { day: "2-digit", month: "short", year: "numeric" })}</span>
                <form action={deleteDecisionAction} className="ml-auto"><input type="hidden" name="id" value={d.id} /><ConfirmSubmit title="Excluir registro" message="Excluir este registro do diário definitivamente?" className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form></div>
              <p className="mt-2 font-medium text-white">{title}</p>
              {d.rationale && <p className="mt-1 whitespace-pre-line text-sm text-slate-400">{d.rationale}</p>}
            </li>
          ); })}</ol>
        )}
      </div>
    );
  }

  async function Docs() {
    const notes = await db.note.findMany({ where: { userId, projectId: p!.id, deletedAt: null }, orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }], take: 30, select: { id: true, title: true, type: true, updatedAt: true } });
    return (
      <div className="space-y-5">
      <Card title="Memória do projeto" icon={<BookOpen className="size-4" />} action={<Link href={`/memoria/nova?projeto=${p!.id}`} className="text-xs text-neon">Nova nota</Link>}>
        <CaptureBox projectId={p!.id} compact />
        {notes.length === 0 ? <p className="mt-3 text-sm text-slate-500">Ideias, links, códigos, prompts e arquivos ligados a este projeto aparecem aqui.</p> : (
          <ul className="mt-3 grid gap-1 sm:grid-cols-2">{notes.map((n) => <li key={n.id} className="flex items-center gap-2 text-sm"><TypeIcon type={n.type as MemType} /><Link href={`/memoria/${n.id}`} className="truncate text-slate-200 hover:text-neon">{n.title}</Link></li>)}</ul>
        )}
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Documentos e links" icon={<ExternalLink className="size-4" />}>
          {p!.documents.length === 0 ? <EmptyState>Guarde aqui links de Figma, repositório, Drive, contratos, referências.</EmptyState> : (
            <ul className="divide-y divide-line">{p!.documents.map((d) => (
              <li key={d.id} className="flex items-center gap-2 py-2.5 text-sm">
                <a href={d.url ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate text-slate-100 hover:text-neon">{d.name}</a>
                <span className="hidden max-w-48 truncate text-xs text-slate-500 sm:block">{d.url ? new URL(d.url).hostname : ""}</span>
                <form action={deleteDocumentAction}><input type="hidden" name="id" value={d.id} /><ConfirmSubmit title="Remover" message={`Remover o link "${d.name}"?`} className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form>
              </li>
            ))}</ul>
          )}
          <ActionForm action={addDocumentAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
            <input type="hidden" name="projectId" value={p!.id} />
            <Field label="Nome" htmlFor="doc-name"><input id="doc-name" name="name" required maxLength={200} placeholder="Ex.: Protótipo no Figma" className={inputCls} /></Field>
            <Field label="Link" htmlFor="doc-url"><input id="doc-url" name="url" required type="url" placeholder="https://" className={inputCls} /></Field>
            <div className="col-span-2"><SubmitButton size="sm">Adicionar link</SubmitButton></div>
          </ActionForm>
          <p className="mt-2 text-[11px] text-slate-500">Para guardar PDFs e imagens do projeto, envie pela Memória e escolha este projeto.</p>
        </Card>
        <Card title="Equipe" icon={<Users className="size-4" />}>
          {p!.members.length === 0 ? <EmptyState>Só você por enquanto. Adicione sócios, freelancers ou clientes para atribuir tarefas.</EmptyState> : (
            <ul className="divide-y divide-line">{p!.members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 py-2.5 text-sm">
                <span className="grid size-8 place-items-center rounded-full bg-white/5 text-xs text-slate-300">{m.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-slate-100">{m.name}</span><span className="text-xs text-slate-500">{[m.role, m.email].filter(Boolean).join(" · ")}</span></span>
                <span className="text-xs text-slate-500">{tasks.filter((t) => t.assignee === m.name && !["DONE", "CANCELED"].includes(t.status)).length} tarefa(s)</span>
                <form action={removeMemberAction}><input type="hidden" name="id" value={m.id} /><ConfirmSubmit title="Remover" message={`Remover ${m.name} do projeto? As tarefas dele voltam para você.`} className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form>
              </li>
            ))}</ul>
          )}
          <ActionForm action={addMemberAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
            <input type="hidden" name="projectId" value={p!.id} />
            <Field label="Nome" htmlFor="mem-name"><input id="mem-name" name="name" required maxLength={120} className={inputCls} /></Field>
            <Field label="Papel" htmlFor="mem-role"><input id="mem-role" name="role" maxLength={80} placeholder="Ex.: Designer" className={inputCls} /></Field>
            <Field label="E-mail (opcional)" htmlFor="mem-mail" className="col-span-2"><input id="mem-mail" name="email" type="email" className={inputCls} /></Field>
            <div className="col-span-2"><SubmitButton size="sm">Adicionar pessoa</SubmitButton></div>
          </ActionForm>
          <p className="mt-2 text-[11px] text-slate-500">É só um registro para organizar responsáveis. Ninguém recebe acesso ao seu Cortex.</p>
        </Card>
      </div>
      </div>
    );
  }

  async function Finance() {
    const f = await projectFinance(userId, p!.id, today);
    const has = f.income > 0 || f.expense > 0;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Link href={`/financas?projeto=${p!.id}&tipo_novo=EXPENSE`} className="inline-flex h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm text-slate-200 hover:border-neon/40"><Wallet className="size-4" />Lançar custo do projeto</Link>
          <Link href={`/financas?projeto=${p!.id}&tipo_novo=INCOME`} className="inline-flex h-9 items-center gap-2 rounded-xl border border-line px-3 text-sm text-slate-200 hover:border-neon/40"><Wallet className="size-4" />Lançar receita do projeto</Link>
        </div>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Receitas (total)" value={f.income} tone="in" />
          <Stat label="Custos (total)" value={f.expense} tone="out" />
          <Stat label="Resultado" value={f.result} tone={f.result >= 0 ? "in" : "out"} sub={f.initialInvestment > 0 ? `investimento inicial ${money(f.initialInvestment)}` : undefined} />
          <Stat label="Orçamento usado" value={f.expense} sub={f.budget > 0 ? `${Math.round((f.expense / f.budget) * 100)}% de ${money(f.budget)}` : "sem orçamento definido"} />
        </section>
        {!has ? <EmptyState>Nenhum lançamento ligado a este projeto. Ao lançar uma receita ou despesa em Finanças, escolha o projeto, ou use os botões acima.</EmptyState> : (
          <div className="grid gap-5 xl:grid-cols-3">
            <Card title="Últimos 6 meses" className="xl:col-span-2"><MonthsChart data={f.series} /></Card>
            <Card title="Planejado x realizado">
              <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="pb-2" /><th className="pb-2 text-right">Previsto/mês</th><th className="pb-2 text-right">Média real</th></tr></thead>
                <tbody className="divide-y divide-line">
                  <tr><td className="py-2 text-slate-300">Custo</td><td className="text-right"><Money value={f.planned.monthlyCost} /></td><td className={cn("text-right", f.planned.monthlyCost > 0 && f.actualAvg.monthlyCost > f.planned.monthlyCost && "text-rose-300")}><Money value={f.actualAvg.monthlyCost} /></td></tr>
                  <tr><td className="py-2 text-slate-300">Receita</td><td className="text-right"><Money value={f.planned.monthlyRevenue} /></td><td className={cn("text-right", f.planned.monthlyRevenue > 0 && f.actualAvg.monthlyRevenue < f.planned.monthlyRevenue && "text-amber-200")}><Money value={f.actualAvg.monthlyRevenue} /></td></tr>
                </tbody></table>
              <p className="mt-2 text-[11px] text-slate-500">Média dos 3 meses completos anteriores. O previsto vem de Ajustes do projeto.</p>
              {f.categories.length > 0 && <><p className="mt-4 mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">Para onde vão os custos</p><ul className="space-y-1">{f.categories.map((c) => <li key={c.name} className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full" style={{ background: c.color }} /><span className="flex-1 truncate text-slate-300">{c.name}</span><Money value={c.total} className="text-xs" /></li>)}</ul></>}
            </Card>
          </div>
        )}
        <div className="grid gap-5 xl:grid-cols-2">
          <Card title="Contas a pagar do projeto" action={<Link href="/financas/contas" className="text-xs text-neon">Contas a pagar</Link>}>
            {f.bills.length === 0 ? <EmptyState>Nenhuma conta em aberto ligada ao projeto.</EmptyState> : <ul className="divide-y divide-line">{f.bills.map((b) => <li key={b.id} className="flex items-center gap-3 py-2 text-sm"><span className="flex-1 truncate text-slate-200">{b.description}</span><span className={cn("text-xs", b.overdue ? "text-rose-300" : "text-slate-500")}>{b.overdue ? "vencida · " : ""}{dateBR(b.dueDate)}</span><Money value={b.amount} /></li>)}</ul>}
          </Card>
          <Card title="Últimos lançamentos" action={<Link href={`/financas`} className="text-xs text-neon">Lançamentos</Link>}>
            {f.recent.length === 0 ? <EmptyState>Nada lançado ainda.</EmptyState> : <ul className="divide-y divide-line">{f.recent.map((t) => <li key={t.id} className="flex items-center gap-3 py-2 text-sm"><span className="w-12 text-xs text-slate-500">{dateBR(t.date)}</span><span className="min-w-0 flex-1 truncate text-slate-200">{t.description}</span><span className="hidden text-xs text-slate-500 sm:block">{t.category ?? ""}</span><Money value={t.amount} signed={t.type === "INCOME" ? "in" : "out"} /></li>)}</ul>}
          </Card>
        </div>
      </div>
    );
  }

  function Settings() {
    const q = p!;
    return (
      <div className="space-y-5">
        <Card title="Dados do projeto">
          <ProjectForm action={updateProjectAction} submit="Salvar alterações" p={{ id: q.id, name: q.name, description: q.description, objective: q.objective, category: q.category, status: q.status, scope: q.scope, startDate: q.startDate ? dateOnly(q.startDate) : null, dueDate: q.dueDate ? dateOnly(q.dueDate) : null, color: q.color, approvedBudget: Number(q.approvedBudget), initialInvestment: Number(q.initialInvestment), monthlyCost: Number(q.monthlyCost), expectedMonthlyRevenue: Number(q.expectedMonthlyRevenue) }} />
          <p className="mt-3 text-xs text-slate-500">O endereço <code>/projetos/{q.slug}</code> não muda ao renomear, para os links continuarem funcionando.</p>
        </Card>
        <Card title="Mudar status rápido">
          <div className="flex flex-wrap gap-2">{(["PLANNING", "IN_PROGRESS", "PAUSED", "COMPLETED", "ARCHIVED"] as const).filter((s) => s !== q.status).map((s) => (
            <form key={s} action={setProjectStatusAction}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="status" value={s} /><ConfirmSubmit message={`Mudar "${q.name}" para ${STATUS_LABEL[s]}?`} className="h-9 border border-line px-3 text-sm text-slate-300 hover:border-neon/40 hover:text-white">{STATUS_LABEL[s]}</ConfirmSubmit></form>
          ))}</div>
        </Card>
        <Card title="Lixeira">
          <form action={trashProjectAction}><input type="hidden" name="id" value={q.id} />
            <ConfirmSubmit message={`Enviar "${q.name}" para a lixeira? Ele sai das listas, da agenda e do dashboard. Os lançamentos financeiros continuam guardados.`} className="h-9 border border-rose-400/30 px-3 text-sm text-rose-200 hover:bg-rose-500/10"><Trash2 className="size-4" />Enviar projeto para a lixeira</ConfirmSubmit></form>
          <p className="mt-2 text-xs text-slate-500">Prefere guardar? Use o status Arquivado.</p>
        </Card>
      </div>
    );
  }
}
