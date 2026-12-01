import "server-only";
import { db } from "@/server/db";
import { availableBalance } from "@/server/domain/finance-summary";
import { addDays, dateOnly, startOfDayIn } from "@/lib/tz";
import { instantToLocal } from "@/lib/agenda/time";
import { findOverlaps } from "@/lib/agenda/overlap";
import { occurrences, type EventOccurrence } from "./events";

export type FeedItem = {
  key: string; kind: "event" | "bill" | "invoice" | "task" | "milestone" | "project";
  title: string; day: string; start: Date; end: Date; allDay: boolean; href: string;
  amount?: number; overdue?: boolean; priority?: string; event?: EventOccurrence; sub?: string; isDemo?: boolean;
};

export type Insight = { tone: "red" | "amber" | "cyan"; text: string; day?: string };

/**
 * Tudo que tem data, numa linha do tempo só: compromissos, contas a pagar, faturas,
 * tarefas e marcos de projetos. As datas de vencimento entram como itens de dia inteiro.
 */
export async function agendaFeed(userId: string, timezone: string, fromDay: string, toDay: string, today: string) {
  const from = startOfDayIn(fromDay, timezone); const to = startOfDayIn(addDays(toDay, 1), timezone);
  const dFrom = new Date(fromDay); const dTo = new Date(toDay);
  const [evs, bills, invoices, tasks, milestones, projects] = await Promise.all([
    occurrences(userId, from, to),
    db.bill.findMany({ where: { userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { gte: dFrom, lte: dTo } }, select: { id: true, description: true, amount: true, dueDate: true, isDemo: true } }),
    db.cardInvoice.findMany({ where: { userId, status: { not: "PAID" }, dueDate: { gte: dFrom, lte: dTo } }, select: { id: true, dueDate: true, totalAmount: true, paidAmount: true, creditCard: { select: { name: true, isDemo: true } } } }),
    db.task.findMany({ where: { userId, deletedAt: null, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] }, dueDate: { gte: dFrom, lte: dTo }, OR: [{ projectId: null }, { project: { deletedAt: null } }] }, select: { id: true, title: true, dueDate: true, priority: true, isDemo: true, project: { select: { name: true, slug: true } } } }),
    db.milestone.findMany({ where: { userId, completedAt: null, dueDate: { gte: dFrom, lte: dTo }, project: { deletedAt: null } }, select: { id: true, name: true, dueDate: true, project: { select: { name: true, slug: true } } } }),
    db.project.findMany({ where: { userId, deletedAt: null, status: { in: ["PLANNING", "IN_PROGRESS", "PAUSED"] }, dueDate: { gte: dFrom, lte: dTo } }, select: { id: true, name: true, slug: true, dueDate: true } }),
  ]);
  const allDayAt = (day: string) => ({ day, start: startOfDayIn(day, timezone), end: startOfDayIn(addDays(day, 1), timezone), allDay: true });

  const items: FeedItem[] = [];
  for (const e of evs) {
    const day = instantToLocal(e.start, timezone).date;
    items.push({ key: `e:${e.id}:${e.start.getTime()}`, kind: "event", title: e.title, day, start: e.start, end: e.end, allDay: e.allDay, href: `/agenda/evento/${e.id}?o=${e.start.getTime()}`, event: e, priority: e.priority, isDemo: e.isDemo, sub: e.location ?? e.project?.name ?? undefined });
  }
  for (const b of bills) { const day = dateOnly(b.dueDate); items.push({ key: `b:${b.id}`, kind: "bill", title: b.description, ...allDayAt(day), href: "/financas/contas", amount: Number(b.amount), overdue: day < today, isDemo: b.isDemo, sub: "conta a pagar" }); }
  for (const i of invoices) { const day = dateOnly(i.dueDate); items.push({ key: `i:${i.id}`, kind: "invoice", title: `Fatura ${i.creditCard.name}`, ...allDayAt(day), href: `/financas/cartoes?fatura=${i.id}`, amount: Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)), overdue: day < today, isDemo: i.creditCard.isDemo, sub: "vencimento da fatura" }); }
  for (const t of tasks) { const day = dateOnly(t.dueDate!); items.push({ key: `t:${t.id}`, kind: "task", title: t.title, ...allDayAt(day), href: t.project ? `/projetos/${t.project.slug}?aba=tarefas` : "/", priority: t.priority, overdue: day < today, isDemo: t.isDemo, sub: t.project ? `tarefa · ${t.project.name}` : "tarefa" }); }
  for (const m of milestones) { const day = dateOnly(m.dueDate!); items.push({ key: `m:${m.id}`, kind: "milestone", title: m.name, ...allDayAt(day), href: `/projetos/${m.project.slug}?aba=roadmap`, overdue: day < today, sub: `marco · ${m.project.name}` }); }
  for (const p of projects) { const day = dateOnly(p.dueDate!); items.push({ key: `p:${p.id}`, kind: "project", title: `Prazo: ${p.name}`, ...allDayAt(day), href: `/projetos/${p.slug}`, overdue: day < today, sub: "prazo do projeto" }); }
  items.sort((a, b) => a.day.localeCompare(b.day) || Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime());
  return items;
}

/** Cruzamentos: conflitos de horário, dias com vencimento e agenda cheia, saldo que não cobre as contas da semana. */
export async function agendaInsights(userId: string, items: FeedItem[], today: string): Promise<Insight[]> {
  const out: Insight[] = [];
  const timed = items.filter((i) => i.kind === "event").map((i) => ({ id: i.key, start: i.start, end: i.end, allDay: i.allDay, title: i.title, day: i.day }));
  for (const [a, b] of findOverlaps(timed).slice(0, 5)) out.push({ tone: "amber", day: a.day, text: `Conflito de horário: "${a.title}" e "${b.title}" se sobrepõem.` });

  const byDay = new Map<string, FeedItem[]>();
  for (const i of items) byDay.set(i.day, [...(byDay.get(i.day) ?? []), i]);
  for (const [day, list] of byDay) {
    const money = list.filter((i) => i.amount && i.amount > 0);
    const meetings = list.filter((i) => i.kind === "event" && !i.allDay).length;
    if (money.length && meetings >= 3 && day >= today) out.push({ tone: "cyan", day, text: `Dia cheio: ${meetings} compromissos e ${money.length} vencimento(s). Deixe o pagamento agendado antes.` });
  }

  const week = items.filter((i) => i.amount && i.day >= today && i.day <= addDays(today, 7));
  const due = week.reduce((s, i) => s + (i.amount ?? 0), 0);
  if (due > 0) {
    const bal = await availableBalance(userId);
    if (bal.accounts > 0 && bal.total < due) out.push({ tone: "red", text: `Os vencimentos dos próximos 7 dias (${due.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}) passam do saldo disponível (${bal.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}).` });
  }
  const late = items.filter((i) => i.overdue && (i.kind === "bill" || i.kind === "invoice"));
  if (late.length) out.push({ tone: "red", text: `${late.length} vencimento(s) já passaram e seguem em aberto.` });
  return out;
}
