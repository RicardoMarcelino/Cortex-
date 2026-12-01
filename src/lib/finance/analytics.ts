import { merchantKey } from "./text";
import { ymAdd } from "./dates";

export type MonthAgg = { ym: string; income: number; expense: number };
export type TxLite = { date: string; amount: number; type: "INCOME" | "EXPENSE"; description: string; category: string | null; installment: boolean; fromBill: boolean };

/** Variação por categoria: mês atual contra a média dos 3 meses anteriores. */
export function categoryVariation(current: Record<string, number>, previous: Record<string, number>[]) {
  const names = new Set([...Object.keys(current), ...previous.flatMap((p) => Object.keys(p))]);
  return [...names].map((name) => {
    const cur = current[name] ?? 0;
    const avg = previous.length ? previous.reduce((s, p) => s + (p[name] ?? 0), 0) / previous.length : 0;
    return { name, current: cur, average: avg, diff: cur - avg, pct: avg > 0 ? ((cur - avg) / avg) * 100 : null };
  }).sort((a, b) => b.current - a.current);
}

export type Recurring = { key: string; label: string; months: number; average: number; last: number; lastDate: string; category: string | null; subscription: boolean };

/**
 * Despesas recorrentes: mesma "loja" (descrição normalizada) em 3 ou mais meses diferentes
 * nos últimos 6, com valor variando no máximo 20% em torno da média. Parcelas não contam.
 */
export function detectRecurring(txs: TxLite[]): Recurring[] {
  const groups = new Map<string, TxLite[]>();
  for (const t of txs) {
    if (t.type !== "EXPENSE" || t.installment) continue;
    const k = merchantKey(t.description);
    if (k.length < 3) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Recurring[] = [];
  for (const [key, list] of groups) {
    const byMonth = new Map<string, number>();
    for (const t of list) byMonth.set(t.date.slice(0, 7), (byMonth.get(t.date.slice(0, 7)) ?? 0) + t.amount);
    if (byMonth.size < 3) continue;
    const values = [...byMonth.values()];
    const avg = values.reduce((s, v) => s + v, 0) / values.length;
    if (values.some((v) => Math.abs(v - avg) > avg * 0.2)) continue;
    const last = [...list].sort((a, b) => b.date.localeCompare(a.date))[0];
    const cat = last.category;
    out.push({ key, label: last.description, months: byMonth.size, average: Math.round(avg * 100) / 100, last: last.amount, lastDate: last.date, category: cat,
      subscription: (cat ?? "").toLowerCase().includes("assinatura") || avg < 200 });
  }
  return out.sort((a, b) => b.average - a.average);
}

export type ProjectionInput = {
  currentMonth: string;                 // "YYYY-MM"
  startBalance: number;
  history: MonthAgg[];                  // meses completos anteriores (variáveis: sem parcelas e sem contas cadastradas)
  committed: Record<string, { expense: number; income: number }>; // por "YYYY-MM": parcelas futuras, contas pendentes, recorrências
};
export type ProjectionMonth = { ym: string; income: number; variableExpense: number; committedExpense: number; committedIncome: number; result: number; balance: number };

/**
 * Projeção de caixa: saldo de hoje + (média de receitas dos meses completos)
 * − (média de gastos variáveis) − compromissos já conhecidos de cada mês.
 * Transparente: cada parcela aparece separada na tabela.
 */
export function projectCashFlow(input: ProjectionInput, months: number): ProjectionMonth[] {
  const h = input.history.slice(-3);
  const avgIncome = h.length ? h.reduce((s, m) => s + m.income, 0) / h.length : 0;
  const avgExpense = h.length ? h.reduce((s, m) => s + m.expense, 0) / h.length : 0;
  let balance = input.startBalance;
  const out: ProjectionMonth[] = [];
  for (let i = 1; i <= months; i++) {
    const ym = ymAdd(input.currentMonth, i);
    const c = input.committed[ym] ?? { expense: 0, income: 0 };
    const result = avgIncome + c.income - avgExpense - c.expense;
    balance += result;
    out.push({ ym, income: round(avgIncome), variableExpense: round(avgExpense), committedExpense: round(c.expense), committedIncome: round(c.income), result: round(result), balance: round(balance) });
  }
  return out;
}
const round = (v: number) => Math.round(v * 100) / 100;
