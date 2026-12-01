import "server-only";
import { categoryVariation, detectRecurring, projectCashFlow, type MonthAgg, type ProjectionMonth, type Recurring } from "@/lib/finance/analytics";
import { addMonthsKeepDay, ymAdd } from "@/lib/finance/dates";
import { dateOnly } from "@/lib/tz";
import { db } from "@/server/db";
import { availableBalance } from "../finance-summary";

export type RadarData = {
  ym: string;
  months: (MonthAgg & { margin: number; personal: number; business: number })[];
  categories: { name: string; color: string; current: number; average: number; diff: number; pct: number | null; share: number }[];
  increased: { name: string; current: number; average: number; diff: number; pct: number | null }[];
  topExpenses: { description: string; amount: number; date: string; category: string | null }[];
  recurring: Recurring[];
  projection: ProjectionMonth[];
  projectionBase: { startBalance: number; avgIncome: number; avgVariableExpense: number; monthsUsed: number };
  netWorthHistory: { ym: string; netWorth: number }[];
  hasData: boolean;
};

type Row = { ym: string; type: string; scope: string; total: string };

/** Tudo que o Radar mostra, calculado só com os lançamentos reais do usuário. */
export async function radar(userId: string, currentYm: string, horizon: 3 | 6): Promise<RadarData> {
  const from = `${ymAdd(currentYm, -5)}-01`;
  const to = `${ymAdd(currentYm, 1)}-01`;
  const end = `${ymAdd(currentYm, horizon + 1)}-01`;

  const [agg, cats, top, recent, rules, futureInst, pendingBills, snapshots, balance] = await Promise.all([
    // receitas e despesas por mês e por escopo (pessoal x empresarial), 6 meses
    db.$queryRaw<Row[]>`
      SELECT to_char(date, 'YYYY-MM') AS ym, type::text, scope::text, SUM(amount)::text AS total
      FROM transactions
      WHERE user_id = ${userId} AND deleted_at IS NULL AND date >= ${new Date(from)}::date AND date < ${new Date(to)}::date
        AND ((type = 'INCOME' AND status = 'PAID') OR (type = 'EXPENSE' AND (status = 'PAID' OR (credit_card_id IS NOT NULL AND status <> 'CANCELED'))))
      GROUP BY 1, 2, 3`,
    // gastos por categoria por mês (mês atual + 3 anteriores)
    db.$queryRaw<{ ym: string; name: string; color: string; total: string }[]>`
      SELECT to_char(t.date, 'YYYY-MM') AS ym, COALESCE(c.name, 'Sem categoria') AS name, COALESCE(c.color, '#64748b') AS color, SUM(t.amount)::text AS total
      FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.user_id = ${userId} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
        AND (t.status = 'PAID' OR (t.credit_card_id IS NOT NULL AND t.status <> 'CANCELED'))
        AND t.date >= ${new Date(`${ymAdd(currentYm, -3)}-01`)}::date AND t.date < ${new Date(to)}::date
      GROUP BY 1, 2, 3`,
    db.transaction.findMany({
      where: { userId, deletedAt: null, type: "EXPENSE", status: { not: "CANCELED" }, date: { gte: new Date(`${currentYm}-01`), lt: new Date(to) } },
      select: { description: true, amount: true, date: true, category: { select: { name: true } } }, orderBy: { amount: "desc" }, take: 8,
    }),
    db.transaction.findMany({
      where: { userId, deletedAt: null, type: "EXPENSE", status: { not: "CANCELED" }, date: { gte: new Date(from), lt: new Date(to) } },
      select: { description: true, amount: true, date: true, installmentPlanId: true, source: true, category: { select: { name: true } } }, take: 5000,
    }),
    db.recurringRule.findMany({ where: { userId, isActive: true }, select: { id: true, type: true, amount: true, dayOfMonth: true, nextRunDate: true } }),
    // parcelas futuras já lançadas (inclui compras parceladas no cartão)
    db.$queryRaw<{ ym: string; total: string }[]>`
      SELECT to_char(date, 'YYYY-MM') AS ym, SUM(amount)::text AS total FROM transactions
      WHERE user_id = ${userId} AND deleted_at IS NULL AND type = 'EXPENSE' AND installment_plan_id IS NOT NULL AND status <> 'CANCELED'
        AND date >= ${new Date(to)}::date AND date < ${new Date(end)}::date GROUP BY 1`,
    db.bill.findMany({ where: { userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { gte: new Date(to), lt: new Date(end) } }, select: { amount: true, dueDate: true, recurringRuleId: true } }),
    db.netWorthSnapshot.findMany({ where: { userId }, orderBy: { month: "asc" }, take: 24, select: { month: true, netWorth: true } }),
    availableBalance(userId),
  ]);

  // ----- meses
  const months: RadarData["months"] = Array.from({ length: 6 }, (_, i) => {
    const ym = ymAdd(currentYm, i - 5);
    const rs = agg.filter((r) => r.ym === ym);
    const sum = (f: (r: Row) => boolean) => rs.filter(f).reduce((s, r) => s + Number(r.total), 0);
    const income = sum((r) => r.type === "INCOME");
    const expense = sum((r) => r.type === "EXPENSE");
    return { ym, income, expense, margin: income - expense, personal: sum((r) => r.type === "EXPENSE" && r.scope === "PERSONAL"), business: sum((r) => r.type === "EXPENSE" && r.scope === "BUSINESS") };
  });

  // ----- categorias
  const byMonth = (ym: string) => Object.fromEntries(cats.filter((c) => c.ym === ym).map((c) => [c.name, Number(c.total)]));
  const colors = Object.fromEntries(cats.map((c) => [c.name, c.color]));
  const current = byMonth(currentYm);
  const variation = categoryVariation(current, [1, 2, 3].map((k) => byMonth(ymAdd(currentYm, -k))));
  const totalCurrent = Object.values(current).reduce((s, v) => s + v, 0);
  const categories = variation.filter((v) => v.current > 0).map((v) => ({ ...v, color: colors[v.name] ?? "#64748b", share: totalCurrent ? (v.current / totalCurrent) * 100 : 0 }));
  const increased = variation.filter((v) => v.pct !== null && v.pct >= 15).sort((a, b) => b.diff - a.diff).slice(0, 6);

  // ----- recorrentes
  const recurring = detectRecurring(recent.map((t) => ({ date: dateOnly(t.date), amount: Number(t.amount), type: "EXPENSE" as const, description: t.description, category: t.category?.name ?? null, installment: Boolean(t.installmentPlanId), fromBill: t.source === "BILL" })));

  // ----- projeção: média dos meses completos (sem parcelas e sem contas cadastradas) + compromissos conhecidos
  const fullMonths = [1, 2, 3].map((k) => ymAdd(currentYm, -k));
  const variable = recent.filter((t) => !t.installmentPlanId && t.source !== "BILL");
  const history: MonthAgg[] = fullMonths.reverse().map((ym) => {
    const m = months.find((x) => x.ym === ym)!;
    const varExpense = variable.filter((t) => dateOnly(t.date).startsWith(ym)).reduce((s, t) => s + Number(t.amount), 0);
    return { ym, income: m.income, expense: varExpense };
  }).filter((m) => m.income > 0 || m.expense > 0);

  const committed: Record<string, { expense: number; income: number }> = {};
  const add = (ym: string, k: "expense" | "income", v: number) => { committed[ym] ??= { expense: 0, income: 0 }; committed[ym][k] += v; };
  for (const r of futureInst) add(r.ym, "expense", Number(r.total));
  const billsByRuleMonth = new Set<string>();
  for (const b of pendingBills) { const ym = dateOnly(b.dueDate).slice(0, 7); add(ym, "expense", Number(b.amount)); if (b.recurringRuleId) billsByRuleMonth.add(`${b.recurringRuleId}|${ym}`); }
  for (const rule of rules) {
    for (let i = 1; i <= horizon; i++) {
      const ym = ymAdd(currentYm, i);
      if (billsByRuleMonth.has(`${rule.id}|${ym}`)) continue;
      if (addMonthsKeepDay(dateOnly(rule.nextRunDate), 0).slice(0, 7) > ym) continue;
      add(ym, rule.type === "INCOME" ? "income" : "expense", Number(rule.amount));
    }
  }
  const projection = projectCashFlow({ currentMonth: currentYm, startBalance: balance.total, history, committed }, horizon);
  const n = history.length || 1;

  return {
    ym: currentYm, months, categories, increased,
    topExpenses: top.map((t) => ({ description: t.description, amount: Number(t.amount), date: dateOnly(t.date), category: t.category?.name ?? null })),
    recurring, projection,
    projectionBase: { startBalance: balance.total, avgIncome: history.reduce((s, m) => s + m.income, 0) / n, avgVariableExpense: history.reduce((s, m) => s + m.expense, 0) / n, monthsUsed: history.length },
    netWorthHistory: snapshots.map((s) => ({ ym: dateOnly(s.month).slice(0, 7), netWorth: Number(s.netWorth) })),
    hasData: months.some((m) => m.income > 0 || m.expense > 0),
  };
}
