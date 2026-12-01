import "server-only";
import { db } from "@/server/db";
import { availableBalance, monthTotals } from "@/server/domain/finance-summary";
import { occurrences } from "@/server/domain/agenda/events";
import { searchMemory } from "@/server/domain/memory/search";
import { healthSignals, progress } from "@/lib/projects/health";
import { money, plural, timeIn } from "@/lib/format";
import { addDays, addMonths, dateOnly, dayOf, diffDays, monthStart, startOfDayIn } from "@/lib/tz";

/**
 * Os relatórios são calculados SÓ com os registros do banco. Cada número exibido sai daqui.
 * Os destaques ("highlights") são frases montadas a partir desses mesmos números.
 */
const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const monthName = (iso: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(toDate(iso));

type CatRow = { name: string | null; color: string | null; total: string };

/** Despesas por categoria no período [start, end) (compras no cartão contam na data da compra). */
async function expensesByCategory(userId: string, start: string, end: string) {
  const rows = await db.$queryRaw<CatRow[]>`
    SELECT c.name, c.color, SUM(t.amount) AS total
    FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.user_id = ${userId} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
      AND (t.status = 'PAID' OR (t.credit_card_id IS NOT NULL AND t.status <> 'CANCELED'))
      AND t.date >= ${toDate(start)}::date AND t.date < ${toDate(end)}::date
    GROUP BY c.name, c.color ORDER BY total DESC`;
  const total = rows.reduce((s, r) => s + Number(r.total), 0);
  return rows.map((r) => ({ name: r.name ?? "Sem categoria", color: r.color ?? "#64748b", amount: Number(r.total), share: total ? Math.round((Number(r.total) / total) * 1000) / 10 : 0 }));
}

async function periodTotals(userId: string, start: string, end: string) {
  const r = (await db.$queryRaw<{ income: string; expense: string }[]>`
    SELECT COALESCE(SUM(amount) FILTER (WHERE type = 'INCOME' AND status = 'PAID'), 0) AS income,
           COALESCE(SUM(amount) FILTER (WHERE type = 'EXPENSE' AND (status = 'PAID' OR (credit_card_id IS NOT NULL AND status <> 'CANCELED'))), 0) AS expense
    FROM transactions WHERE user_id = ${userId} AND deleted_at IS NULL AND date >= ${toDate(start)}::date AND date < ${toDate(end)}::date`)[0];
  return { income: Number(r.income), expense: Number(r.expense) };
}

async function billsBetween(userId: string, from: string, to: string, today: string) {
  const [bills, invoices] = await Promise.all([
    db.bill.findMany({ where: { userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { gte: toDate(from), lte: toDate(to) } }, orderBy: { dueDate: "asc" }, take: 20, select: { id: true, description: true, amount: true, dueDate: true } }),
    db.cardInvoice.findMany({ where: { userId, status: { not: "PAID" }, dueDate: { gte: toDate(from), lte: toDate(to) } }, orderBy: { dueDate: "asc" }, take: 10, include: { creditCard: { select: { name: true } } } }),
  ]);
  return [
    ...bills.map((b) => ({ kind: "conta" as const, description: b.description, amount: Number(b.amount), due: dateOnly(b.dueDate), days: diffDays(today, dateOnly(b.dueDate)) })),
    ...invoices.filter((i) => Number(i.totalAmount) - Number(i.paidAmount) > 0.004)
      .map((i) => ({ kind: "fatura" as const, description: `Fatura ${i.creditCard.name}`, amount: Math.round((Number(i.totalAmount) - Number(i.paidAmount)) * 100) / 100, due: dateOnly(i.dueDate), days: diffDays(today, dateOnly(i.dueDate)) })),
  ].sort((a, b) => a.due.localeCompare(b.due));
}

// ------------------------------------------------------------------------------------ resumo do dia

export async function buildDailyBriefing(userId: string, date: string, timezone: string) {
  const from = startOfDayIn(date, timezone), to = startOfDayIn(addDays(date, 1), timezone);
  const [bal, evs, dueTasks, overdueTasks, bills, inbox, yesterday, pending] = await Promise.all([
    availableBalance(userId),
    occurrences(userId, from, to),
    db.task.findMany({ where: { userId, deletedAt: null, project: { deletedAt: null }, status: { notIn: ["DONE", "CANCELED"] }, dueDate: toDate(date) }, take: 10, select: { title: true, priority: true, project: { select: { name: true, slug: true } } } }),
    db.task.findMany({ where: { userId, deletedAt: null, project: { deletedAt: null }, status: { notIn: ["DONE", "CANCELED"] }, dueDate: { lt: toDate(date) } }, orderBy: { dueDate: "asc" }, take: 10, select: { title: true, dueDate: true, project: { select: { name: true, slug: true } } } }),
    billsBetween(userId, addDays(date, -30), addDays(date, 3), date),
    db.note.count({ where: { userId, deletedAt: null, inInbox: true } }),
    periodTotals(userId, addDays(date, -1), date),
    db.assistantAction.count({ where: { userId, status: "AWAITING_CONFIRMATION", expiresAt: { gt: new Date() } } }),
  ]);
  // briefing antes das reuniões: o que a Memória já sabe sobre cada compromisso de hoje
  const events = await Promise.all(evs.slice(0, 8).map(async (e) => {
    let related: { id: string; title: string }[] = [];
    if (!e.allDay || e.title.length > 3) {
      try { related = (await searchMemory(userId, e.title, { limit: 2 })).hits.map((h) => ({ id: h.id, title: h.title })); } catch { related = []; }
    }
    return { title: e.title, time: e.allDay ? "dia todo" : timeIn(e.start, timezone), location: e.location, project: e.project?.name ?? null, related };
  }));
  const overdueBills = bills.filter((b) => b.days < 0), soonBills = bills.filter((b) => b.days >= 0);
  const highlights: string[] = [];
  highlights.push(events.length ? `${plural(events.length, "compromisso", "compromissos")} hoje${events[0] ? `, o primeiro às ${events[0].time}: ${events[0].title}` : ""}.` : "Agenda livre hoje.");
  if (overdueBills.length) highlights.push(`${plural(overdueBills.length, "conta atrasada", "contas atrasadas")}, somando ${money(overdueBills.reduce((s, b) => s + b.amount, 0))}.`);
  if (soonBills.length) highlights.push(`${plural(soonBills.length, "conta vence", "contas vencem")} até ${addDays(date, 3).slice(8)}/${addDays(date, 3).slice(5, 7)}: ${money(soonBills.reduce((s, b) => s + b.amount, 0))}.`);
  if (dueTasks.length || overdueTasks.length) highlights.push(`${dueTasks.length ? plural(dueTasks.length, "tarefa para hoje", "tarefas para hoje") : "Nenhuma tarefa para hoje"}${overdueTasks.length ? `; ${plural(overdueTasks.length, "atrasada", "atrasadas")}` : ""}.`);
  if (inbox) highlights.push(`${plural(inbox, "item", "itens")} na caixa de entrada da Memória.`);
  if (pending) highlights.push(`${plural(pending, "cartão do Cortex aguarda", "cartões do Cortex aguardam")} sua confirmação.`);
  return {
    date, balance: bal.total, yesterdayExpense: yesterday.expense, events,
    tasks: { today: dueTasks.map((t) => ({ title: t.title, project: t.project?.name ?? "", slug: t.project?.slug ?? "" })), overdue: overdueTasks.map((t) => ({ title: t.title, project: t.project?.name ?? "", slug: t.project?.slug ?? "", due: t.dueDate ? dateOnly(t.dueDate) : null })) },
    bills, inbox, pendingActions: pending, highlights,
  };
}

// --------------------------------------------------------------------------------- revisão semanal

export async function buildWeeklyReview(userId: string, weekStart: string, timezone: string) {
  const end = addDays(weekStart, 7), nextEnd = addDays(end, 7);
  const [tot, prev, cats, done, overdue, evs, nextEvs, notes, bills] = await Promise.all([
    periodTotals(userId, weekStart, end), periodTotals(userId, addDays(weekStart, -7), weekStart), expensesByCategory(userId, weekStart, end),
    db.task.count({ where: { userId, deletedAt: null, status: "DONE", completedAt: { gte: startOfDayIn(weekStart, timezone), lt: startOfDayIn(end, timezone) } } }),
    db.task.count({ where: { userId, deletedAt: null, project: { deletedAt: null }, status: { notIn: ["DONE", "CANCELED"] }, dueDate: { lt: toDate(end) } } }),
    occurrences(userId, startOfDayIn(weekStart, timezone), startOfDayIn(end, timezone)),
    occurrences(userId, startOfDayIn(end, timezone), startOfDayIn(nextEnd, timezone)),
    db.note.count({ where: { userId, deletedAt: null, createdAt: { gte: startOfDayIn(weekStart, timezone), lt: startOfDayIn(end, timezone) } } }),
    billsBetween(userId, end, addDays(end, 6), end),
  ]);
  const highlights: string[] = [];
  const d = pct(tot.expense, prev.expense);
  highlights.push(`Você gastou ${money(tot.expense)} na semana${d !== null ? ` (${d >= 0 ? "+" : ""}${d}% em relação à anterior)` : ""} e recebeu ${money(tot.income)}.`);
  if (cats[0]) highlights.push(`Maior gasto: ${cats[0].name}, com ${money(cats[0].amount)} (${cats[0].share}%).`);
  highlights.push(`${plural(done, "tarefa concluída", "tarefas concluídas")}${overdue ? `; ${plural(overdue, "ficou atrasada", "ficaram atrasadas")}` : ""}.`);
  highlights.push(`${plural(nextEvs.length, "compromisso", "compromissos")} na próxima semana${bills.length ? ` e ${plural(bills.length, "conta", "contas")} para pagar (${money(bills.reduce((s, b) => s + b.amount, 0))})` : ""}.`);
  if (notes) highlights.push(`${plural(notes, "nova anotação", "novas anotações")} na Memória.`);
  return {
    weekStart, weekEnd: addDays(end, -1), income: tot.income, expense: tot.expense, prevExpense: prev.expense, expenseDeltaPct: d, categories: cats.slice(0, 8),
    tasksDone: done, tasksOverdue: overdue, eventsCount: evs.length, notesCaptured: notes,
    nextWeek: nextEvs.slice(0, 8).map((e) => ({ title: e.title, date: dayOf(e.start, timezone), time: e.allDay ? "dia todo" : timeIn(e.start, timezone) })),
    billsNext: bills, highlights,
  };
}

// ---------------------------------------------------------------------------------- finanças do mês

export async function buildMonthlyFinance(userId: string, anyDay: string, today?: string) {
  const start = monthStart(anyDay), end = addMonths(start, 1), prevStart = addMonths(start, -1);
  const [cur, prev, cats, prevCats, daily, top, card, billsPaid, billsOpen, goals] = await Promise.all([
    monthTotals(userId, start), monthTotals(userId, prevStart), expensesByCategory(userId, start, end), expensesByCategory(userId, prevStart, start),
    db.$queryRaw<{ d: Date; total: string }[]>`
      SELECT date AS d, SUM(amount) AS total FROM transactions
      WHERE user_id = ${userId} AND deleted_at IS NULL AND type = 'EXPENSE' AND (status = 'PAID' OR (credit_card_id IS NOT NULL AND status <> 'CANCELED'))
        AND date >= ${toDate(start)}::date AND date < ${toDate(end)}::date GROUP BY date ORDER BY date`,
    db.transaction.findMany({ where: { userId, deletedAt: null, type: "EXPENSE", status: { not: "CANCELED" }, date: { gte: toDate(start), lt: toDate(end) } }, orderBy: { amount: "desc" }, take: 5, select: { description: true, amount: true, date: true, category: { select: { name: true } } } }),
    db.transaction.aggregate({ where: { userId, deletedAt: null, type: "EXPENSE", creditCardId: { not: null }, status: { not: "CANCELED" }, date: { gte: toDate(start), lt: toDate(end) } }, _sum: { amount: true } }),
    db.bill.count({ where: { userId, deletedAt: null, status: "PAID", dueDate: { gte: toDate(start), lt: toDate(end) } } }),
    db.bill.count({ where: { userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { gte: toDate(start), lt: toDate(end) } } }),
    db.financialGoal.findMany({ where: { userId }, select: { name: true, targetAmount: true, currentAmount: true, achievedAt: true }, take: 10 }),
  ]);
  const result = cur.income - cur.expense;
  const savingsRate = cur.income > 0 ? Math.round((result / cur.income) * 100) : null;
  // série diária acumulada de gastos (para o gráfico)
  const byDay = new Map(daily.map((r) => [dateOnly(r.d), Number(r.total)]));
  const series: { day: string; expense: number; cumulative: number }[] = [];
  let acc = 0;
  const stop = today && today < end ? addDays(today, 1) : end; // mês em andamento: a linha para em hoje
  for (let d = start; d < stop; d = addDays(d, 1)) { const v = byDay.get(d) ?? 0; acc += v; series.push({ day: d.slice(8), expense: v, cumulative: Math.round(acc * 100) / 100 }); }
  const prevMap = new Map(prevCats.map((c) => [c.name, c.amount]));
  const grew = cats.map((c) => ({ name: c.name, amount: c.amount, prev: prevMap.get(c.name) ?? 0, diff: c.amount - (prevMap.get(c.name) ?? 0) })).filter((c) => c.diff > 0).sort((a, b) => b.diff - a.diff);

  const highlights: string[] = [];
  const de = pct(cur.expense, prev.expense);
  highlights.push(`Em ${monthName(start)} entraram ${money(cur.income)} e saíram ${money(cur.expense)}: ${result >= 0 ? "sobrou" : "faltou"} ${money(Math.abs(result))}${savingsRate !== null && result > 0 ? ` (${savingsRate}% do que entrou)` : ""}.`);
  if (de !== null) highlights.push(`Os gastos ${de >= 0 ? "subiram" : "caíram"} ${Math.abs(de)}% em relação ao mês anterior (${money(prev.expense)}).`);
  if (cats[0]) highlights.push(`A maior categoria foi ${cats[0].name}: ${money(cats[0].amount)}, ${cats[0].share}% dos gastos.`);
  if (grew[0] && grew[0].prev > 0) highlights.push(`Quem mais cresceu: ${grew[0].name}, ${money(grew[0].diff)} a mais que no mês anterior.`);
  if (Number(card._sum.amount ?? 0) > 0) highlights.push(`No cartão foram ${money(Number(card._sum.amount))}.`);
  if (billsOpen) highlights.push(`${plural(billsOpen, "conta do mês segue em aberto", "contas do mês seguem em aberto")}.`);
  return {
    month: start.slice(0, 7), monthLabel: monthName(start), income: cur.income, expense: cur.expense, result, savingsRate,
    pendingIncome: cur.pendingIncome, pendingExpense: cur.pendingExpense, prev: { income: prev.income, expense: prev.expense }, expenseDeltaPct: de,
    categories: cats, grew: grew.slice(0, 3), series, cardSpend: Number(card._sum.amount ?? 0), billsPaid, billsOpen,
    topExpenses: top.map((t) => ({ description: t.description, amount: Number(t.amount), date: dateOnly(t.date), category: t.category?.name ?? null })),
    goals: goals.map((g) => ({ name: g.name, target: Number(g.targetAmount), current: Number(g.currentAmount), pct: Number(g.targetAmount) > 0 ? Math.min(100, Math.round((Number(g.currentAmount) / Number(g.targetAmount)) * 100)) : 0 })),
    highlights,
  };
}

// ------------------------------------------------------------------------------ projetos no período

export async function buildProjects(userId: string, anyDay: string, today: string, timezone: string) {
  const start = monthStart(anyDay), end = addMonths(start, 1);
  const projects = await db.project.findMany({
    where: { userId, deletedAt: null, status: { not: "ARCHIVED" } }, orderBy: { createdAt: "asc" },
    select: { id: true, name: true, slug: true, status: true, dueDate: true, approvedBudget: true, updatedAt: true, tasks: { where: { deletedAt: null }, select: { status: true, dueDate: true, completedAt: true, updatedAt: true } } },
  });
  const spentRows = await db.$queryRaw<{ project_id: string; total: string }[]>`
    SELECT project_id, SUM(amount) AS total FROM transactions WHERE user_id = ${userId} AND deleted_at IS NULL AND type = 'EXPENSE' AND status <> 'CANCELED' AND project_id IS NOT NULL GROUP BY project_id`;
  const spent = new Map(spentRows.map((r) => [r.project_id, Number(r.total)]));
  const from = startOfDayIn(start, timezone), to = startOfDayIn(end, timezone);
  const rows = projects.map((p) => {
    const tasks = p.tasks.map((t) => ({ status: t.status, dueDate: t.dueDate ? dateOnly(t.dueDate) : null, completedAt: t.completedAt?.toISOString() ?? null }));
    const last = [p.updatedAt, ...p.tasks.map((t) => t.updatedAt)].sort((a, b) => b.getTime() - a.getTime())[0];
    const h = healthSignals({ status: p.status, dueDate: p.dueDate ? dateOnly(p.dueDate) : null, tasks, lastActivity: last ? dateOnly(last) : null, today, approvedBudget: Number(p.approvedBudget ?? 0), spent: spent.get(p.id) ?? 0 });
    const pr = progress(tasks);
    return {
      name: p.name, slug: p.slug, status: p.status, level: h.level, signals: h.signals.map((s) => s.text), pct: pr.pct, done: pr.done, total: pr.total,
      overdue: tasks.filter((t) => !["DONE", "CANCELED"].includes(t.status) && t.dueDate && t.dueDate < today).length,
      doneInPeriod: p.tasks.filter((t) => t.status === "DONE" && t.completedAt && t.completedAt >= from && t.completedAt < to).length,
      budget: Number(p.approvedBudget ?? 0), spent: spent.get(p.id) ?? 0, dueDate: p.dueDate ? dateOnly(p.dueDate) : null,
    };
  });
  const done = rows.reduce((s, r) => s + r.doneInPeriod, 0);
  const risk = rows.filter((r) => r.level === "risk");
  const highlights = [
    `${plural(done, "tarefa concluída", "tarefas concluídas")} em ${monthName(start)}, em ${plural(rows.length, "projeto ativo", "projetos ativos")}.`,
    risk.length ? `Em risco: ${risk.map((r) => r.name).join(", ")}.` : "Nenhum projeto em risco.",
    ...rows.filter((r) => r.overdue).slice(0, 3).map((r) => `${r.name}: ${plural(r.overdue, "tarefa atrasada", "tarefas atrasadas")}.`),
  ];
  return { month: start.slice(0, 7), monthLabel: monthName(start), projects: rows, tasksDone: done, highlights };
}

export type DailyBriefing = Awaited<ReturnType<typeof buildDailyBriefing>>;
export type WeeklyReview = Awaited<ReturnType<typeof buildWeeklyReview>>;
export type MonthlyFinance = Awaited<ReturnType<typeof buildMonthlyFinance>>;
export type ProjectsReport = Awaited<ReturnType<typeof buildProjects>>;
