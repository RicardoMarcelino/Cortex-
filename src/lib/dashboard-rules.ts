import { diffDays } from "./tz";
import { money, plural } from "./format";

export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export const PRIORITY_WEIGHT: Record<Priority, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
export const PRIORITY_LABEL: Record<Priority, string> = { URGENT: "Urgente", HIGH: "Alta", MEDIUM: "Média", LOW: "Baixa" };

export type DueItem = { id: string; kind: "bill" | "invoice"; title: string; amount: number; dueDate: string; isDemo: boolean };
export type EventItem = { id: string; title: string; startAt: string; day: string; allDay: boolean; location: string | null; priority: Priority; context: "PERSONAL" | "PROFESSIONAL"; isDemo: boolean };
export type TaskItem = { id: string; title: string; priority: Priority; status: "TODO" | "IN_PROGRESS" | "BLOCKED"; dueDate: string | null; project: string | null; projectSlug?: string | null; isDemo: boolean };
export type ProjectItem = { id: string; slug: string; name: string; color: string; status: string; total: number; done: number; dueDate: string | null; nextMilestone: { name: string; dueDate: string | null } | null };

export type DashboardData = {
  firstName: string;
  timezone: string;
  today: string;
  balance: { total: number; accounts: number };
  month: { income: number; expense: number; pendingIncome: number; pendingExpense: number };
  previousMonthExpense: number;
  due: DueItem[];          // vencidas + próximos 7 dias
  events: EventItem[];     // próximos 7 dias
  tasks: TaskItem[];       // em aberto
  projects: ProjectItem[]; // em andamento / planejamento
  hasDemo: boolean;
};

export type AlertLevel = "critical" | "warning" | "info";
export type Alert = { level: AlertLevel; title: string; detail: string; href: string | null };

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

/** Atrasadas primeiro, depois prioridade, depois prazo mais próximo. */
export function sortTasks(tasks: TaskItem[], today: string): TaskItem[] {
  return [...tasks].sort((a, b) => {
    const la = a.dueDate && a.dueDate < today ? 1 : 0;
    const lb = b.dueDate && b.dueDate < today ? 1 : 0;
    if (la !== lb) return lb - la;
    const p = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (p) return p;
    return (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31");
  });
}

/** Alertas críticos: regras fixas sobre os dados reais. Nada é estimado. */
export function buildAlerts(d: DashboardData): Alert[] {
  const out: Alert[] = [];
  const overdue = d.due.filter((x) => x.dueDate < d.today);
  const dueToday = d.due.filter((x) => x.dueDate === d.today);
  const upcoming = d.due.filter((x) => x.dueDate >= d.today);

  if (overdue.length) {
    const oldest = overdue.reduce((a, b) => (a.dueDate < b.dueDate ? a : b));
    out.push({ level: "critical", title: plural(overdue.length, "conta vencida", "contas vencidas"),
      detail: `${money(sum(overdue))} em atraso; a mais antiga venceu há ${plural(diffDays(oldest.dueDate, d.today), "dia", "dias")}.`, href: null });
  }
  if (d.balance.accounts > 0 && d.balance.total < 0) {
    out.push({ level: "critical", title: "Saldo negativo", detail: `Saldo disponível de ${money(d.balance.total)}.`, href: null });
  }
  const upcomingTotal = sum(upcoming) + sum(overdue);
  if (d.balance.accounts > 0 && upcomingTotal > 0 && upcomingTotal > d.balance.total) {
    out.push({ level: "critical", title: "Contas acima do saldo",
      detail: `Vencem ${money(upcomingTotal)} até ${d.today === upcoming.at(-1)?.dueDate ? "hoje" : "os próximos 7 dias"} (incluindo atrasadas) e o saldo é ${money(d.balance.total)}.`, href: null });
  }
  if (dueToday.length) {
    out.push({ level: "warning", title: plural(dueToday.length, "conta vence hoje", "contas vencem hoje"),
      detail: dueToday.map((x) => `${x.title} (${money(x.amount)})`).join(", "), href: null });
  }
  const lateTasks = d.tasks.filter((t) => t.dueDate && t.dueDate < d.today);
  if (lateTasks.length) {
    out.push({ level: "warning", title: plural(lateTasks.length, "tarefa atrasada", "tarefas atrasadas"),
      detail: sortTasks(lateTasks, d.today).slice(0, 3).map((t) => t.title).join(", "), href: null });
  }
  for (const p of d.projects) {
    if (p.dueDate && p.dueDate < d.today) out.push({ level: "warning", title: `Prazo do projeto ${p.name} vencido`, detail: `Venceu há ${plural(diffDays(p.dueDate, d.today), "dia", "dias")}.`, href: null });
    else if (p.dueDate && diffDays(d.today, p.dueDate) <= 7) out.push({ level: "info", title: `Prazo do projeto ${p.name} em ${plural(diffDays(d.today, p.dueDate), "dia", "dias")}`, detail: `${p.total ? Math.round((p.done / p.total) * 100) : 0}% concluído.`, href: null });
  }
  if (d.month.income > 0 && d.month.expense > d.month.income) {
    out.push({ level: "warning", title: "Despesas do mês acima das receitas", detail: `Diferença de ${money(d.month.expense - d.month.income)} até agora.`, href: null });
  }
  if (d.previousMonthExpense > 0 && d.month.expense > d.previousMonthExpense * 1.2) {
    const pct = Math.round((d.month.expense / d.previousMonthExpense - 1) * 100);
    out.push({ level: "info", title: `Despesas ${pct}% acima do mês passado`, detail: `${money(d.month.expense)} neste mês contra ${money(d.previousMonthExpense)} no mês anterior inteiro.`, href: null });
  }
  const order: Record<AlertLevel, number> = { critical: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

/** Resumo do dia em frases curtas, só com o que existe nos dados. */
export function buildSummary(d: DashboardData): string[] {
  const lines: string[] = [];
  const eventsToday = d.events.filter((e) => e.day === d.today);
  const dueToday = d.due.filter((x) => x.dueDate === d.today);
  const overdue = d.due.filter((x) => x.dueDate < d.today);
  const next = d.due.filter((x) => x.dueDate > d.today);
  const urgent = sortTasks(d.tasks.filter((t) => t.priority === "URGENT" || t.priority === "HIGH" || (t.dueDate && t.dueDate <= d.today)), d.today);

  if (eventsToday.length) lines.push(`Hoje você tem ${plural(eventsToday.length, "compromisso", "compromissos")}${eventsToday[0] ? `, começando por "${eventsToday[0].title}"` : ""}.`);
  if (overdue.length) lines.push(`Resolva primeiro ${plural(overdue.length, "conta atrasada", "contas atrasadas")} (${money(sum(overdue))}).`);
  if (dueToday.length) lines.push(`${plural(dueToday.length, "conta vence", "contas vencem")} hoje, somando ${money(sum(dueToday))}.`);
  if (next.length) lines.push(`Nos próximos 7 dias vencem mais ${plural(next.length, "conta", "contas")} (${money(sum(next))}).`);
  if (urgent.length) lines.push(`${plural(urgent.length, "tarefa pede", "tarefas pedem")} atenção; comece por "${urgent[0].title}".`);
  if (d.month.income > 0 || d.month.expense > 0) {
    const diff = d.month.income - d.month.expense;
    lines.push(diff >= 0 ? `No mês, as receitas superam as despesas em ${money(diff)}.` : `No mês, as despesas superam as receitas em ${money(-diff)}.`);
  }
  if (!lines.length) {
    lines.push(d.balance.accounts === 0
      ? "Ainda não há dados financeiros. Cadastre sua primeira conta em Finanças ou carregue os dados de demonstração para ver o dashboard funcionando."
      : "Nada pendente para hoje com base nos seus registros.");
  }
  return lines;
}
