import "server-only";
import { db, dbForUser } from "@/server/db";
import { availableBalance, monthTotals } from "./finance-summary";
import { occurrences } from "./agenda/events";
import { addDays, addMonths, dateOnly, dayOf, startOfDayIn, todayIn } from "@/lib/tz";
import { displayName, firstName } from "@/lib/names";
import type { DashboardData, DueItem, Priority } from "@/lib/dashboard-rules";

/** Tudo que o Dashboard Central mostra, lido do banco do usuário logado. */
export async function loadDashboard(userId: string): Promise<DashboardData> {
  const scoped = dbForUser(userId);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, timezone: true } });
  const tz = user.timezone;
  const today = todayIn(tz);
  const in7 = addDays(today, 7);
  const now = new Date();

  const [balance, month, prevMonth, bills, invoices, events, tasks, projects, demoCounts] = await Promise.all([
    availableBalance(userId),
    monthTotals(userId, today),
    monthTotals(userId, addMonths(today, -1)),
    scoped.bill.findMany({
      where: { deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { lte: new Date(in7) } },
      select: { id: true, description: true, amount: true, dueDate: true, isDemo: true }, orderBy: { dueDate: "asc" }, take: 30,
    }),
    scoped.cardInvoice.findMany({
      where: { status: { in: ["OPEN", "CLOSED", "OVERDUE"] }, dueDate: { lte: new Date(in7) } },
      select: { id: true, dueDate: true, totalAmount: true, paidAmount: true, creditCard: { select: { name: true, isDemo: true } } }, orderBy: { dueDate: "asc" },
    }),
    occurrences(userId, startOfDayIn(today, tz), startOfDayIn(in7, tz)).then((l) => l.slice(0, 40)),
    scoped.task.findMany({
      where: { deletedAt: null, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] }, OR: [{ projectId: null }, { project: { deletedAt: null } }] },
      select: { id: true, title: true, priority: true, status: true, dueDate: true, isDemo: true, project: { select: { name: true, slug: true } } }, take: 200,
    }),
    scoped.project.findMany({
      where: { deletedAt: null, status: { in: ["IN_PROGRESS", "PLANNING"] } },
      select: {
        id: true, slug: true, name: true, color: true, status: true, dueDate: true,
        tasks: { where: { deletedAt: null, status: { not: "CANCELED" } }, select: { status: true } },
        milestones: { where: { completedAt: null }, select: { name: true, dueDate: true }, orderBy: [{ position: "asc" }], take: 1 },
      },
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }], take: 8,
    }),
    Promise.all([
      scoped.transaction.count({ where: { isDemo: true } }),
      scoped.bill.count({ where: { isDemo: true } }),
      scoped.event.count({ where: { isDemo: true } }),
      scoped.task.count({ where: { isDemo: true } }),
      scoped.financialAccount.count({ where: { isDemo: true } }),
    ]),
  ]);

  const due: DueItem[] = [
    ...bills.map((b) => ({ id: b.id, kind: "bill" as const, title: b.description, amount: Number(b.amount), dueDate: dateOnly(b.dueDate), isDemo: b.isDemo })),
    ...invoices
      .filter((i) => Number(i.totalAmount) - Number(i.paidAmount) > 0)
      .map((i) => ({ id: i.id, kind: "invoice" as const, title: `Fatura ${i.creditCard.name}`, amount: Number(i.totalAmount) - Number(i.paidAmount), dueDate: dateOnly(i.dueDate), isDemo: i.creditCard.isDemo })),
  ].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    firstName: firstName(displayName(user.name, user.email)),
    timezone: tz,
    today,
    balance,
    month,
    previousMonthExpense: prevMonth.expense,
    due,
    events: events
      // compromissos que já terminaram hoje saem da lista; os de dia inteiro ficam até o fim do dia
      .filter((e) => (e.allDay ? dayOf(e.start, tz) >= today : e.end >= now)).slice(0, 12)
      .map((e) => ({ id: e.id, title: e.title, startAt: e.start.toISOString(), day: dayOf(e.start, tz), allDay: e.allDay, location: e.location, priority: e.priority as Priority, context: e.context, isDemo: e.isDemo })),
    tasks: tasks.map((t) => ({ id: t.id, title: t.title, priority: t.priority as Priority, status: t.status as "TODO" | "IN_PROGRESS" | "BLOCKED", dueDate: t.dueDate ? dateOnly(t.dueDate) : null, project: t.project?.name ?? null, projectSlug: t.project?.slug ?? null, isDemo: t.isDemo })),
    projects: projects.map((p) => ({
      id: p.id, slug: p.slug, name: p.name, color: p.color, status: p.status,
      total: p.tasks.length, done: p.tasks.filter((t) => t.status === "DONE").length,
      dueDate: p.dueDate ? dateOnly(p.dueDate) : null,
      nextMilestone: p.milestones[0] ? { name: p.milestones[0].name, dueDate: p.milestones[0].dueDate ? dateOnly(p.milestones[0].dueDate) : null } : null,
    })),
    hasDemo: demoCounts.some((c) => c > 0),
  };
}

