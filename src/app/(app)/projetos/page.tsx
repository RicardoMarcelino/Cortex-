import Link from "next/link";
import { FolderPlus, Lightbulb } from "lucide-react";
import { currentUser } from "@/server/session-user";
import { projectCards } from "@/server/domain/projects/projects";
import { Card } from "@/components/ui/card";
import { ProjectForm } from "@/components/projects/project-form";
import { HealthBadge, Progress } from "@/components/projects/health-badge";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Tag } from "@/components/finance/ui";
import { STATUS_LABEL } from "@/lib/projects/health";
import { dateBR, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createProjectAction, promoteIdeaAction } from "./actions";

export const metadata = { title: "Projetos" };
export const dynamic = "force-dynamic";

const FILTERS = [
  { k: "ativos", label: "Ativos", match: ["PLANNING", "IN_PROGRESS", "PAUSED"] },
  { k: "ideias", label: "Ideias", match: ["IDEA"] },
  { k: "concluidos", label: "Concluídos", match: ["COMPLETED"] },
  { k: "arquivados", label: "Arquivados", match: ["ARCHIVED"] },
];

export default async function Projetos({ searchParams }: { searchParams: Promise<{ f?: string; novo?: string }> }) {
  const sp = await searchParams;
  const { userId, timezone, today } = await currentUser();
  const all = await projectCards(userId, timezone, today);
  const filter = FILTERS.find((x) => x.k === sp.f) ?? FILTERS[0];
  const list = all.filter((p) => filter.match.includes(p.status)).sort((a, b) => ({ risk: 0, attention: 1, ok: 2, idle: 3 }[a.health.level] - { risk: 0, attention: 1, ok: 2, idle: 3 }[b.health.level]));
  const active = all.filter((p) => FILTERS[0].match.includes(p.status));
  const atRisk = active.filter((p) => p.health.level === "risk").length;
  const stalled = active.filter((p) => p.health.signals.some((s) => s.code === "stalled")).length;
  const result = active.reduce((s, p) => s + p.income - p.expense, 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Módulo D</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Projetos</h1>
        </div>
        <Link href={sp.novo ? "/projetos" : "/projetos?novo=1"} className="inline-flex h-10 items-center gap-2 rounded-xl bg-neon px-4 text-sm font-medium text-abyss shadow-neon hover:brightness-110"><FolderPlus className="size-4" />{sp.novo ? "Fechar" : "Novo projeto"}</Link>
      </header>

      {sp.novo && <Card title="Novo projeto"><ProjectForm action={createProjectAction} submit="Criar projeto" /></Card>}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Ativos", String(active.length)], ["Em risco", String(atRisk)], ["Parados há 14+ dias", String(stalled)], ["Resultado dos ativos", money(result)]].map(([l, v]) => (
          <div key={l} className="glass rounded-2xl p-4"><p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{l}</p><p className="tabular mt-2 whitespace-nowrap font-mono text-lg font-semibold text-white sm:text-xl">{v}</p></div>
        ))}
      </section>

      <nav aria-label="Filtrar projetos" className="no-scrollbar flex gap-1 overflow-x-auto">
        {FILTERS.map((x) => {
          const n = all.filter((p) => x.match.includes(p.status)).length;
          return <Link key={x.k} href={`/projetos?f=${x.k}`} aria-current={x.k === filter.k ? "page" : undefined} className={cn("whitespace-nowrap rounded-xl border px-3.5 py-2 text-sm", x.k === filter.k ? "border-neon/40 bg-neon/10 text-white" : "border-line text-slate-400 hover:text-white")}>{x.label} <span className="text-slate-500">{n}</span></Link>;
        })}
      </nav>

      {list.length === 0 ? <EmptyState>{filter.k === "ideias" ? "Nenhuma ideia guardada. Crie um projeto com status Ideia para não perder o pensamento." : "Nada por aqui."}</EmptyState> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.map((p) => (
            <article key={p.id} className="glass flex min-w-0 flex-col rounded-2xl p-5">
              <div className="flex items-start gap-3">
                <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: p.color, boxShadow: `0 0 12px ${p.color}` }} />
                <div className="min-w-0 flex-1">
                  <Link href={`/projetos/${p.slug}`} className="block truncate text-lg font-medium text-white hover:text-neon">{p.name}</Link>
                  <p className="text-xs text-slate-500">{STATUS_LABEL[p.status]} · {p.category}{p.dueDate ? ` · prazo ${dateBR(p.dueDate)}` : ""}{p.isDemo ? " · demo" : ""}</p>
                </div>
                <HealthBadge level={p.health.level} />
              </div>
              {p.description && <p className="mt-3 line-clamp-2 text-sm text-slate-400">{p.description}</p>}
              {p.status !== "IDEA" && (
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs text-slate-400"><span>{p.progress.total ? `${p.progress.done}/${p.progress.total} tarefas` : "Sem tarefas"}</span><span>{p.progress.pct}%</span></div>
                  <Progress pct={p.progress.pct} color={p.color} label={`Progresso de ${p.name}`} />
                </div>
              )}
              {p.nextMilestone && <p className="mt-3 text-xs text-slate-400">Próxima fase: <span className="text-slate-200">{p.nextMilestone.name}</span>{p.nextMilestone.dueDate ? ` · até ${dateBR(p.nextMilestone.dueDate)}` : ""}</p>}
              {(p.income > 0 || p.expense > 0) && (
                <p className="mt-2 text-xs text-slate-400">Receitas <span className="text-emerald-300">{money(p.income)}</span> · custos <span className="text-rose-300">{money(p.expense)}</span>{p.approvedBudget > 0 ? ` · orçamento ${money(p.approvedBudget)}` : ""}</p>
              )}
              {p.health.signals.length > 0 && (
                <ul className="mt-3 space-y-1">{p.health.signals.slice(0, 3).map((s) => <li key={s.code} className={cn("text-xs", s.tone === "red" ? "text-rose-300" : s.tone === "amber" ? "text-amber-200" : "text-cyan-200")}>• {s.text}</li>)}</ul>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                <Link href={`/projetos/${p.slug}`} className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-200 hover:border-neon/40">Abrir</Link>
                {p.status !== "IDEA" && <Link href={`/projetos/${p.slug}?aba=tarefas`} className="rounded-lg border border-line px-3 py-1.5 text-xs text-slate-400 hover:text-white">Tarefas{p.openTasks ? ` (${p.openTasks})` : ""}</Link>}
                {p.status === "IDEA" && (
                  <form action={promoteIdeaAction}><input type="hidden" name="id" value={p.id} />
                    <ConfirmSubmit message={`Transformar "${p.name}" em projeto (planejamento, com fases MVP e Melhorias futuras)?`} className="border border-neon/40 text-white hover:bg-neon/10"><Lightbulb className="size-3.5" />Virar projeto</ConfirmSubmit></form>
                )}
                {p.lastActivity && <Tag>mexido em {dateBR(p.lastActivity)}</Tag>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
