import Link from "next/link";
import { CountUp } from "@/components/fx/count-up";
import { CaptureBox } from "@/components/memory/capture-box";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, CircleAlert, FolderKanban, Info, ListChecks, Receipt, Sparkles, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Clock } from "@/components/clock";
import { buildAlerts, buildSummary, sortTasks, PRIORITY_LABEL, type DashboardData, type Priority } from "@/lib/dashboard-rules";
import { greetingFor } from "@/lib/dates";
import { dateBR, money, plural, timeIn, weekdayShort } from "@/lib/format";
import { diffDays } from "@/lib/tz";
import { cn } from "@/lib/utils";
import { ClearDemoButton, LoadDemoButton } from "./demo-controls";

const tone = {
  URGENT: "border-rose-400/30 bg-rose-500/10 text-rose-200",
  HIGH: "border-amber-400/30 bg-amber-500/10 text-amber-200",
  MEDIUM: "border-sky-400/30 bg-sky-500/10 text-sky-200",
  LOW: "border-line bg-wash/5 text-slate-300",
} satisfies Record<Priority, string>;

function Pill({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", className)}>{children}</span>;
}
const Demo = ({ on }: { on: boolean }) => (on ? <Pill className="border-amber-400/30 bg-amber-500/10 font-mono uppercase tracking-wider text-amber-300">demo</Pill> : null);

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}

function Kpi({ label, value, sub, icon, accent }: { label: string; value: ReactNode; sub: string; icon: ReactNode; accent: "neon" | "green" | "red" | "amber" }) {
  const glow = { neon: "from-cyan-400/25", green: "from-emerald-400/20", red: "from-rose-400/20", amber: "from-amber-400/20" }[accent];
  const color = { neon: "text-neon", green: "text-emerald-300", red: "text-rose-300", amber: "text-amber-300" }[accent];
  return (
    <div className="glass @container relative animate-fade-up overflow-hidden rounded-2xl p-4 sm:p-5">
      <div className={cn("pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-gradient-to-br to-transparent blur-2xl", glow)} />
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{label}</span>
        <span className={color}>{icon}</span>
      </div>
      {/* o número encolhe junto com o cartão: "R$ 13.609,60" nunca fica cortado */}
      <p className="tabular mt-3 whitespace-nowrap font-mono text-[clamp(0.9rem,12cqi,1.5rem)] font-semibold text-ink">{value}</p>
      <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">{sub}</p>
    </div>
  );
}

export function Dashboard({ data }: { data: DashboardData }) {
  const alerts = buildAlerts(data);
  const summary = buildSummary(data);
  const tasks = sortTasks(data.tasks, data.today).slice(0, 6);
  const dueTotal = data.due.reduce((s, x) => s + x.amount, 0);
  const result = data.month.income - data.month.expense;
  const noFinance = data.balance.accounts === 0 && data.month.income === 0 && data.month.expense === 0;

  return (
    <div className="space-y-6">
      {data.hasDemo && (
        <div role="note" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3">
          <p className="text-sm text-amber-100"><span className="font-mono text-xs font-semibold tracking-wider">[DADOS DE DEMONSTRAÇÃO]</span> Parte dos números abaixo é fictícia e está marcada com “demo”.</p>
          <ClearDemoButton />
        </div>
      )}

      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Centro de comando</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink md:text-4xl">
          {greetingFor(data.timezone)}, <span className="bg-gradient-to-r from-tech-soft to-neon bg-clip-text text-transparent">{data.firstName}</span>
        </h1>
        <div className="mt-2"><Clock timezone={data.timezone} /></div>
      </header>

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Saldo disponível" icon={<Wallet className="size-4" />} accent={data.balance.total < 0 ? "red" : "neon"}
          value={data.balance.accounts ? <CountUp value={data.balance.total} /> : "—"} sub={data.balance.accounts ? plural(data.balance.accounts, "conta ativa", "contas ativas") : "Nenhuma conta cadastrada"} />
        <Kpi label="Receitas do mês" icon={<ArrowUpRight className="size-4" />} accent="green"
          value={<CountUp value={data.month.income} />} sub={data.month.pendingIncome ? `+ ${money(data.month.pendingIncome)} a receber` : "Recebidas no mês"} />
        <Kpi label="Despesas do mês" icon={<ArrowDownRight className="size-4" />} accent="red"
          value={<CountUp value={data.month.expense} />} sub={data.month.pendingExpense ? `+ ${money(data.month.pendingExpense)} a pagar` : "Inclui compras no cartão"} />
        <Kpi label="Contas a vencer" icon={<Receipt className="size-4" />} accent="amber"
          value={<CountUp value={dueTotal} />} sub={data.due.length ? `${plural(data.due.length, "conta", "contas")} até ${dateBR(data.due.at(-1)!.dueDate)}` : "Nada nos próximos 7 dias"} />
      </section>

      <CaptureBox compact />

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Resumo do dia" icon={<Sparkles className="size-4" />} className="xl:col-span-2"
          action={<Link href="/relatorios/hoje" className="text-xs text-neon hover:underline">Resumo completo</Link>}>
          <ul className="space-y-2.5">
            {summary.map((line, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed text-slate-300">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-neon shadow-[0_0_8px_var(--color-neon)]" />{line}
              </li>
            ))}
          </ul>
          {noFinance && !data.hasDemo && <div className="mt-4"><LoadDemoButton /></div>}
          <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-600">Gerado a partir dos seus registros · resultado do mês {money(result)}</p>
        </Card>

        <Card title="Alertas críticos" icon={<AlertTriangle className="size-4" />}>
          {alerts.length === 0 ? <Empty>Nenhum alerta agora.</Empty> : (
            <ul className="space-y-2.5">
              {alerts.map((a, i) => {
                const Icon = a.level === "critical" ? CircleAlert : a.level === "warning" ? AlertTriangle : Info;
                const cls = a.level === "critical" ? "border-rose-400/25 bg-rose-500/[0.08] text-rose-100" : a.level === "warning" ? "border-amber-400/25 bg-amber-500/[0.07] text-amber-100" : "border-sky-400/25 bg-sky-500/[0.07] text-sky-100";
                return (
                  <li key={i} className={cn("flex gap-3 rounded-xl border p-3", cls)}>
                    <Icon className="mt-0.5 size-4 shrink-0" />
                    <span><span className="block text-sm font-medium">{a.title}</span><span className="block text-xs opacity-80">{a.detail}</span></span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <Card title="Contas a vencer · 7 dias" icon={<Receipt className="size-4" />}>
          {data.due.length === 0 ? <Empty>Nenhuma conta pendente até {dateBR(addDaysLabel(data.today))}.</Empty> : (
            <ul className="divide-y divide-line">
              {data.due.slice(0, 7).map((b) => {
                const d = diffDays(data.today, b.dueDate);
                return (
                  <li key={b.kind + b.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-slate-200">{b.title}</span>
                      <span className="flex items-center gap-2 text-xs text-slate-500">{weekdayShort(b.dueDate)}, {dateBR(b.dueDate)}<Demo on={b.isDemo} /></span>
                    </span>
                    <span className="text-right">
                      <span className="tabular block font-mono text-sm text-ink">{money(b.amount)}</span>
                      {d < 0 ? <Pill className={tone.URGENT}>vencida há {d * -1}d</Pill> : d === 0 ? <Pill className={tone.HIGH}>hoje</Pill> : <Pill className={tone.LOW}>em {d}d</Pill>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Próximos compromissos" icon={<CalendarClock className="size-4" />}>
          {data.events.length === 0 ? <Empty>Nenhum compromisso nos próximos 7 dias.</Empty> : (
            <ul className="space-y-2">
              {data.events.slice(0, 6).map((e) => (
                <li key={`${e.id}:${e.startAt}`}><Link href={`/agenda/evento/${e.id}?o=${new Date(e.startAt).getTime()}`} className="flex items-center gap-3 rounded-xl border border-line bg-wash/[0.02] p-2.5 transition hover:border-neon/30">
                  <span className="grid w-14 shrink-0 place-items-center rounded-lg bg-tech/15 py-1.5 text-center">
                    <span className="block font-mono text-[10px] uppercase text-tech-soft">{e.day === data.today ? "hoje" : `${weekdayShort(e.day)} ${dateBR(e.day, { day: "2-digit" })}`}</span>
                    <span className="tabular block font-mono text-xs font-semibold text-ink">{e.allDay ? "dia" : timeIn(new Date(e.startAt), data.timezone)}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-200">{e.title}</span>
                    <span className="flex items-center gap-2 text-xs text-slate-500"><span className="truncate">{e.context === "PROFESSIONAL" ? "Profissional" : "Pessoal"}{e.location ? ` · ${e.location}` : ""}</span><Demo on={e.isDemo} /></span>
                  </span>
                  <Pill className={tone[e.priority]}>{PRIORITY_LABEL[e.priority]}</Pill>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Tarefas prioritárias" icon={<ListChecks className="size-4" />} className="lg:col-span-2 2xl:col-span-1">
          {tasks.length === 0 ? <Empty>Nenhuma tarefa em aberto.</Empty> : (
            <ul className="space-y-2.5">
              {tasks.map((t) => {
                const late = t.dueDate && t.dueDate < data.today;
                return (
                  <li key={t.id} className="flex items-center gap-3">
                    <span className={cn("size-2 shrink-0 rounded-full", late || t.priority === "URGENT" ? "bg-rose-400" : t.priority === "HIGH" ? "bg-amber-400" : "bg-sky-400")} />
                    <span className="min-w-0 flex-1">
                      {t.projectSlug ? <Link href={`/projetos/${t.projectSlug}?aba=tarefas`} className="block truncate text-sm text-slate-200 hover:text-neon">{t.title}</Link> : <span className="block truncate text-sm text-slate-200">{t.title}</span>}
                      <span className="flex items-center gap-2 text-xs text-slate-500"><span className="truncate">{t.project ?? "Sem projeto"}{t.dueDate ? ` · até ${dateBR(t.dueDate)}` : ""}{t.status === "IN_PROGRESS" ? " · em andamento" : t.status === "BLOCKED" ? " · bloqueada" : ""}</span><Demo on={t.isDemo} /></span>
                    </span>
                    {late ? <Pill className={tone.URGENT}>atrasada</Pill> : <Pill className={tone[t.priority]}>{PRIORITY_LABEL[t.priority]}</Pill>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      <Card title="Projetos em andamento" icon={<FolderKanban className="size-4" />}>
        {data.projects.length === 0 ? <Empty>Nenhum projeto em andamento ou em planejamento.</Empty> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {data.projects.map((p) => {
              const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
              return (
                <article key={p.id} id={`projeto-${p.slug}`} className="scroll-mt-24 rounded-xl border border-line bg-wash/[0.02] p-4 target:ring-1 target:ring-neon/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color, boxShadow: `0 0 10px ${p.color}` }} />
                      <Link href={`/projetos/${p.slug}`} className="truncate text-sm font-medium text-slate-100 hover:text-neon">{p.name}</Link>
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{p.status === "IN_PROGRESS" ? "em andamento" : "planejamento"}</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-wash/5" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${p.name}`}>
                    <div className="h-full rounded-full bg-gradient-to-r from-tech to-neon" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {p.total ? `${p.done}/${p.total} tarefas · ${pct}%` : "Sem tarefas ainda"}
                    {p.nextMilestone ? ` · próxima etapa: ${p.nextMilestone.name}` : ""}
                    {p.dueDate ? ` · prazo ${dateBR(p.dueDate)}` : ""}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

function addDaysLabel(today: string) {
  const d = new Date(today + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}
