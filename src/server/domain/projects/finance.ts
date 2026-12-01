import "server-only";
import { db } from "@/server/db";
import { ymAdd } from "@/lib/finance/dates";
import { dateOnly } from "@/lib/tz";

type Row = { ym: string; type: string; total: string };

/** Finanças de um projeto: totais, 6 meses, categorias, contas em aberto, últimos lançamentos e o planejado x realizado. */
export async function projectFinance(userId: string, projectId: string, today: string) {
  const ym = today.slice(0, 7); const from = `${ymAdd(ym, -5)}-01`;
  const [p, months, cats, bills, recent, totalsAll] = await Promise.all([
    db.project.findFirstOrThrow({ where: { id: projectId, userId }, select: { approvedBudget: true, initialInvestment: true, monthlyCost: true, expectedMonthlyRevenue: true } }),
    db.$queryRaw<Row[]>`SELECT to_char(date, 'YYYY-MM') AS ym, type::text AS type, SUM(amount)::text AS total FROM transactions
      WHERE user_id = ${userId} AND project_id = ${projectId} AND deleted_at IS NULL AND type IN ('INCOME','EXPENSE') AND date >= ${new Date(from)} GROUP BY 1, 2`,
    db.$queryRaw<{ name: string | null; color: string | null; total: string }[]>`SELECT c.name, c.color, SUM(t.amount)::text AS total FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.user_id = ${userId} AND t.project_id = ${projectId} AND t.deleted_at IS NULL AND t.type = 'EXPENSE' GROUP BY 1, 2 ORDER BY SUM(t.amount) DESC LIMIT 6`,
    db.bill.findMany({ where: { userId, projectId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] } }, orderBy: { dueDate: "asc" }, take: 10 }),
    db.transaction.findMany({ where: { userId, projectId, deletedAt: null, type: { in: ["INCOME", "EXPENSE"] } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 12, include: { category: { select: { name: true } } } }),
    db.$queryRaw<{ type: string; total: string }[]>`SELECT type::text AS type, SUM(amount)::text AS total FROM transactions WHERE user_id = ${userId} AND project_id = ${projectId} AND deleted_at IS NULL AND type IN ('INCOME','EXPENSE') GROUP BY 1`,
  ]);
  const series = Array.from({ length: 6 }, (_, k) => ymAdd(ym, k - 5)).map((m) => ({
    ym: m, income: Number(months.find((r) => r.ym === m && r.type === "INCOME")?.total ?? 0), expense: Number(months.find((r) => r.ym === m && r.type === "EXPENSE")?.total ?? 0),
  })).map((x) => ({ ...x, margin: x.income - x.expense }));
  const income = Number(totalsAll.find((r) => r.type === "INCOME")?.total ?? 0);
  const expense = Number(totalsAll.find((r) => r.type === "EXPENSE")?.total ?? 0);
  // média dos 3 meses completos anteriores (o mês atual ainda está em andamento)
  const done = series.slice(2, 5);
  const avg = (k: "income" | "expense") => done.reduce((s, x) => s + x[k], 0) / done.length;
  return {
    income, expense, result: income - expense,
    budget: Number(p.approvedBudget), initialInvestment: Number(p.initialInvestment),
    planned: { monthlyCost: Number(p.monthlyCost), monthlyRevenue: Number(p.expectedMonthlyRevenue) },
    actualAvg: { monthlyCost: avg("expense"), monthlyRevenue: avg("income") },
    series, categories: cats.map((c) => ({ name: c.name ?? "Sem categoria", color: c.color ?? "#64748b", total: Number(c.total) })),
    bills: bills.map((b) => ({ id: b.id, description: b.description, amount: Number(b.amount), dueDate: dateOnly(b.dueDate), overdue: dateOnly(b.dueDate) < today })),
    recent: recent.map((t) => ({ id: t.id, description: t.description, amount: Number(t.amount), type: t.type, date: dateOnly(t.date), category: t.category?.name ?? null, status: t.status })),
  };
}
