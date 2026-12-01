import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bot, CalendarClock, Download, ListTodo, Lightbulb, Receipt, RefreshCw, Sparkles, Wallet } from "lucide-react";
import { currentUser } from "@/server/session-user";
import { getReport, KIND_LABEL, type ReportKind } from "@/server/domain/reports/reports";
import type { DailyBriefing, MonthlyFinance, ProjectsReport, WeeklyReview } from "@/server/domain/reports/build";
import { aiEnabled } from "@/server/ai/models";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { EmptyState, Money, Stat, Tag } from "@/components/finance/ui";
import { CategoryBars, CumulativeChart } from "@/components/reports/charts";
import { PrintButton } from "@/components/reports/print-button";
import { LEVEL_LABEL, STATUS_LABEL } from "@/lib/projects/health";
import { money } from "@/lib/format";
import { analyzeReportAction, generateReportAction } from "../actions";

export const metadata = { title: "Relatório" };
export const dynamic = "force-dynamic";

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default async function Relatorio({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await currentUser();
  const r = await getReport(userId, id.slice(0, 40));
  if (!r) notFound();
  const kind = r.type as ReportKind;
  const data = r.data as Record<string, unknown> | null;
  const start = r.periodStart.toISOString().slice(0, 10);
  const highlights = (data?.highlights as string[] | undefined) ?? [];
  const csv = kind === "MONTHLY_FINANCE" || kind === "WEEKLY_REVIEW";

  return (
    <div className="report-print space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/relatorios" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white print:hidden"><ArrowLeft className="size-3.5" />Relatórios</Link>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">{KIND_LABEL[kind] ?? r.type}{r.trigger === "SCHEDULED" ? " · automático" : ""}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">{r.title}</h1>
          <p className="mt-1 text-xs text-slate-500">Calculado em {r.completedAt?.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) ?? "—"} a partir dos seus registros.</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <ActionForm action={generateReportAction}><input type="hidden" name="kind" value={kind} /><input type="hidden" name="day" value={start} /><SubmitButton size="sm" variant="ghost" pendingText="Recalculando..."><RefreshCw />Recalcular</SubmitButton></ActionForm>
          {csv && <a href={`/api/relatorios/${r.id}/csv`} className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm text-slate-300 hover:bg-white/5 hover:text-white"><Download className="size-4" />Lançamentos (CSV)</a>}
          <PrintButton />
        </div>
      </header>

      {r.status !== "READY" || !data ? (
        <Card><EmptyState>{r.status === "FAILED" ? `Não foi possível calcular: ${r.error ?? "erro desconhecido"}. Toque em Recalcular.` : "Ainda calculando. Recarregue em instantes."}</EmptyState></Card>
      ) : (
        <>
          <Card title="Destaques" icon={<Lightbulb className="size-4" />}>
            <ul className="space-y-2">{highlights.map((h) => <li key={h} className="flex gap-2 text-sm text-slate-200"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-neon" />{h}</li>)}</ul>
          </Card>

          <Card title="Análise do Cortex" icon={<Sparkles className="size-4" />} className="print:break-inside-avoid">
            {r.summary ? (
              <>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200" data-analysis>{r.summary}</p>
                <p className="mt-2 text-[11px] text-slate-500">Escrita pela IA a partir dos números deste relatório. Confira os valores nas seções abaixo.</p>
              </>
            ) : aiEnabled() ? (
              <ActionForm action={analyzeReportAction} className="print:hidden">
                <input type="hidden" name="id" value={r.id} />
                <p className="mb-3 text-sm text-slate-400">O Cortex lê os números abaixo e escreve o que foi bem, o que pede atenção e os padrões que se repetem.</p>
                <SubmitButton size="sm" pendingText="Analisando..."><Bot />Pedir análise</SubmitButton>
              </ActionForm>
            ) : <p className="text-sm text-slate-400">Com a chave de IA ligada, o Cortex escreve aqui uma leitura destes números.</p>}
          </Card>

          {kind === "DAILY_BRIEFING" && <Daily d={data as unknown as DailyBriefing} />}
          {kind === "WEEKLY_REVIEW" && <Weekly d={data as unknown as WeeklyReview} />}
          {kind === "MONTHLY_FINANCE" && <Monthly d={data as unknown as MonthlyFinance} />}
          {kind === "PROJECTS" && <Projects d={data as unknown as ProjectsReport} />}
        </>
      )}
    </div>
  );
}

function Daily({ d }: { d: DailyBriefing }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Agenda de hoje" icon={<CalendarClock className="size-4" />} className="lg:col-span-2">
        {d.events.length === 0 ? <EmptyState>Nenhum compromisso hoje.</EmptyState> : (
          <ul className="space-y-3">
            {d.events.map((e, i) => (
              <li key={i} className="rounded-xl border border-line p-3">
                <p className="text-sm text-white"><span className="mr-2 font-mono text-neon">{e.time}</span>{e.title}{e.location ? <span className="text-slate-500"> · {e.location}</span> : null}</p>
                {e.related.length > 0 && (
                  <p className="mt-1.5 text-xs text-slate-400">Para preparar: {e.related.map((n, k) => <span key={n.id}>{k > 0 && " · "}<Link href={`/memoria/${n.id}`} className="text-neon hover:underline">{n.title}</Link></span>)}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Tarefas" icon={<ListTodo className="size-4" />}>
        {d.tasks.today.length + d.tasks.overdue.length === 0 ? <EmptyState>Nada para hoje.</EmptyState> : (
          <ul className="space-y-1.5 text-sm">
            {d.tasks.overdue.map((t, i) => <li key={`o${i}`} className="flex justify-between gap-2"><Link href={`/projetos/${t.slug}`} className="text-slate-200 hover:text-white">{t.title} <span className="text-slate-500">· {t.project}</span></Link><Tag tone="red">atrasada{t.due ? ` ${br(t.due)}` : ""}</Tag></li>)}
            {d.tasks.today.map((t, i) => <li key={`t${i}`} className="flex justify-between gap-2"><Link href={`/projetos/${t.slug}`} className="text-slate-200 hover:text-white">{t.title} <span className="text-slate-500">· {t.project}</span></Link><Tag tone="cyan">hoje</Tag></li>)}
          </ul>
        )}
      </Card>
      <Card title="Dinheiro" icon={<Wallet className="size-4" />}>
        <div className="grid grid-cols-2 gap-3"><Stat label="Saldo disponível" value={d.balance} /><Stat label="Gasto ontem" value={d.yesterdayExpense} tone="out" /></div>
        {d.bills.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-sm">{d.bills.map((b, i) => <li key={i} className="flex justify-between gap-2"><span className="text-slate-200">{b.description}</span><span className="flex items-center gap-2"><Money value={b.amount} /><Tag tone={b.days < 0 ? "red" : b.days === 0 ? "amber" : "slate"}>{b.days < 0 ? "atrasada" : b.days === 0 ? "hoje" : br(b.due)}</Tag></span></li>)}</ul>
        )}
      </Card>
    </div>
  );
}

function Weekly({ d }: { d: WeeklyReview }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="A semana em números" icon={<Wallet className="size-4" />}>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Entradas" value={d.income} tone="in" /><Stat label="Saídas" value={d.expense} tone="out" sub={d.expenseDeltaPct !== null ? `${d.expenseDeltaPct >= 0 ? "+" : ""}${d.expenseDeltaPct}% vs. semana anterior` : undefined} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[["Tarefas feitas", d.tasksDone], ["Compromissos", d.eventsCount], ["Anotações", d.notesCaptured]].map(([l, v]) => <div key={String(l)} className="rounded-xl border border-line p-2"><dd className="text-xl font-semibold text-white">{v}</dd><dt className="text-[11px] text-slate-500">{l}</dt></div>)}
        </dl>
      </Card>
      <Card title="Para onde foi o dinheiro" icon={<Receipt className="size-4" />}>
        {d.categories.length ? <CategoryBars data={d.categories} /> : <EmptyState>Nenhum gasto na semana.</EmptyState>}
      </Card>
      <Card title="Próxima semana" icon={<CalendarClock className="size-4" />} className="lg:col-span-2">
        {d.nextWeek.length + d.billsNext.length === 0 ? <EmptyState>Nada marcado ainda.</EmptyState> : (
          <ul className="space-y-1.5 text-sm">
            {d.nextWeek.map((e, i) => <li key={`e${i}`} className="flex gap-3"><span className="w-24 shrink-0 font-mono text-xs text-neon">{br(e.date)} {e.time}</span><span className="text-slate-200">{e.title}</span></li>)}
            {d.billsNext.map((b, i) => <li key={`b${i}`} className="flex gap-3"><span className="w-24 shrink-0 font-mono text-xs text-amber-200">{br(b.due)}</span><span className="text-slate-200">{b.description} · {money(b.amount)}</span></li>)}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Monthly({ d }: { d: MonthlyFinance }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title={`Resultado de ${d.monthLabel}`} icon={<Wallet className="size-4" />} className="lg:col-span-2">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Entradas" value={d.income} tone="in" sub={d.pendingIncome ? `+ ${money(d.pendingIncome)} a receber` : undefined} />
          <Stat label="Saídas" value={d.expense} tone="out" sub={d.expenseDeltaPct !== null ? `${d.expenseDeltaPct >= 0 ? "+" : ""}${d.expenseDeltaPct}% vs. mês anterior` : undefined} />
          <Stat label="Resultado" value={d.result} tone={d.result >= 0 ? "in" : "out"} sub={d.savingsRate !== null && d.result > 0 ? `${d.savingsRate}% guardado` : undefined} />
          <Stat label="No cartão" value={d.cardSpend} sub={`${d.billsPaid} conta(s) paga(s), ${d.billsOpen} em aberto`} />
        </div>
      </Card>
      <Card title="Gasto acumulado no mês" icon={<Receipt className="size-4" />}><CumulativeChart data={d.series} /></Card>
      <Card title="Por categoria" icon={<Receipt className="size-4" />}>{d.categories.length ? <CategoryBars data={d.categories} /> : <EmptyState>Nenhum gasto no mês.</EmptyState>}</Card>
      <Card title="Maiores gastos" icon={<Receipt className="size-4" />}>
        {d.topExpenses.length === 0 ? <EmptyState>Nenhum gasto no mês.</EmptyState> : (
          <table className="w-full text-sm"><tbody>{d.topExpenses.map((t, i) => <tr key={i} className="border-t border-line first:border-0"><td className="py-1.5 font-mono text-xs text-slate-500">{br(t.date)}</td><td className="py-1.5 text-slate-200">{t.description}<span className="text-slate-500">{t.category ? ` · ${t.category}` : ""}</span></td><td className="py-1.5 text-right"><Money value={t.amount} /></td></tr>)}</tbody></table>
        )}
      </Card>
      <Card title="Metas" icon={<Wallet className="size-4" />}>
        {d.goals.length === 0 ? <EmptyState>Nenhuma meta cadastrada.</EmptyState> : (
          <ul className="space-y-3">{d.goals.map((g) => <li key={g.name}><p className="flex justify-between text-sm"><span className="text-slate-200">{g.name}</span><span className="text-slate-400">{money(g.current)} de {money(g.target)}</span></p><div className="mt-1 h-2 rounded-full bg-white/5" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded-full bg-neon" style={{ width: `${g.pct}%` }} /></div></li>)}</ul>
        )}
      </Card>
    </div>
  );
}

function Projects({ d }: { d: ProjectsReport }) {
  return (
    <Card title={`Projetos em ${d.monthLabel}`} icon={<ListTodo className="size-4" />}>
      {d.projects.length === 0 ? <EmptyState>Nenhum projeto ativo.</EmptyState> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-slate-500"><th className="pb-2 font-normal">Projeto</th><th className="pb-2 font-normal">Saúde</th><th className="pb-2 text-right font-normal">Feitas no mês</th><th className="pb-2 text-right font-normal">Progresso</th><th className="pb-2 text-right font-normal">Atrasadas</th><th className="pb-2 text-right font-normal">Gasto / orçamento</th></tr></thead>
            <tbody>
              {d.projects.map((p) => (
                <tr key={p.slug} className="border-t border-line align-top">
                  <td className="py-2"><Link href={`/projetos/${p.slug}`} className="text-slate-100 hover:text-neon">{p.name}</Link><span className="block text-xs text-slate-500">{STATUS_LABEL[p.status as keyof typeof STATUS_LABEL] ?? p.status}{p.signals[0] ? ` · ${p.signals[0]}` : ""}</span></td>
                  <td className="py-2"><Tag tone={p.level === "risk" ? "red" : p.level === "attention" ? "amber" : p.level === "ok" ? "green" : "slate"}>{LEVEL_LABEL[p.level]}</Tag></td>
                  <td className="py-2 text-right text-slate-200">{p.doneInPeriod}</td>
                  <td className="py-2 text-right text-slate-200">{p.total ? `${p.pct}% (${p.done}/${p.total})` : "—"}</td>
                  <td className="py-2 text-right">{p.overdue ? <span className="text-rose-300">{p.overdue}</span> : <span className="text-slate-500">0</span>}</td>
                  <td className="py-2 text-right text-slate-300">{money(p.spent)}{p.budget ? ` / ${money(p.budget)}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
