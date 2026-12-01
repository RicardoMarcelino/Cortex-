import "server-only";
import { dbAmount } from "@/lib/finance/money";
import { monthStart } from "@/lib/tz";
import { db } from "@/server/db";
import { availableBalance } from "../finance-summary";
import { assertOwned, FinanceError, record } from "./common";

export type NetWorth = { cash: number; investments: number; assets: number; debts: number; netWorth: number };

export async function netWorth(userId: string): Promise<NetWorth> {
  const [cash, inv, assets, debts] = await Promise.all([
    availableBalance(userId),
    db.investment.aggregate({ where: { userId, isActive: true }, _sum: { currentValue: true } }),
    db.asset.aggregate({ where: { userId }, _sum: { currentValue: true } }),
    db.debt.aggregate({ where: { userId, status: { not: "PAID_OFF" } }, _sum: { outstanding: true } }),
  ]);
  const r = { cash: cash.total, investments: Number(inv._sum.currentValue ?? 0), assets: Number(assets._sum.currentValue ?? 0), debts: Number(debts._sum.outstanding ?? 0) };
  return { ...r, netWorth: r.cash + r.investments + r.assets - r.debts };
}

/** Grava a foto do patrimônio do mês (atualiza se já existir). Vira histórico mês a mês. */
export async function snapshotNetWorth(userId: string, today: string) {
  const nw = await netWorth(userId);
  const month = new Date(monthStart(today));
  await db.netWorthSnapshot.upsert({
    where: { userId_month: { userId, month } },
    create: { userId, month, cash: dbAmount(nw.cash), investments: dbAmount(nw.investments), assets: dbAmount(nw.assets), debts: dbAmount(nw.debts), netWorth: dbAmount(nw.netWorth) },
    update: { cash: dbAmount(nw.cash), investments: dbAmount(nw.investments), assets: dbAmount(nw.assets), debts: dbAmount(nw.debts), netWorth: dbAmount(nw.netWorth) },
  });
  return nw;
}

export async function updateInvestmentValue(userId: string, id: string, value: number, date: string) {
  if (!(value >= 0)) throw new FinanceError("Valor inválido.");
  return db.$transaction(async (tx) => {
    const inv = await tx.investment.findFirst({ where: { id, userId } });
    if (!inv) throw new FinanceError("Investimento não encontrado.");
    await tx.investment.update({ where: { id }, data: { currentValue: dbAmount(value) } });
    await tx.investmentSnapshot.upsert({ where: { investmentId_date: { investmentId: id, date: new Date(date) } }, create: { userId, investmentId: id, date: new Date(date), value: dbAmount(value) }, update: { value: dbAmount(value) } });
    await record(tx, userId, "investment.valued", "Investment", id, { value }, { value: inv.currentValue.toString() });
  });
}

/** Pagamento de dívida: reduz o saldo devedor e, se informada a conta, lança a despesa. */
export async function payDebt(userId: string, id: string, amount: number, accountId: string | null, date: string) {
  if (!(amount > 0)) throw new FinanceError("Informe um valor maior que zero.");
  return db.$transaction(async (tx) => {
    const d = await tx.debt.findFirst({ where: { id, userId } });
    if (!d) throw new FinanceError("Dívida não encontrada.");
    if (amount > Number(d.outstanding) + 0.004) throw new FinanceError("O valor é maior que o saldo devedor.");
    await assertOwned(tx, userId, { accountId });
    const outstanding = Math.max(0, Number(d.outstanding) - amount);
    await tx.debt.update({ where: { id }, data: { outstanding: dbAmount(outstanding), status: outstanding <= 0.004 ? "PAID_OFF" : d.status, installmentsLeft: d.installmentsLeft ? Math.max(0, d.installmentsLeft - 1) : d.installmentsLeft } });
    if (accountId) {
      await tx.transaction.create({ data: { userId, type: "EXPENSE", status: "PAID", description: `Pagamento de dívida: ${d.creditor}`, amount: dbAmount(amount), date: new Date(date), settledAt: new Date(date), accountId, scope: d.scope, source: "MANUAL", notes: "Lançado automaticamente ao registrar o pagamento da dívida." } });
    }
    await record(tx, userId, "debt.paid", "Debt", id, { amount, outstanding });
    return outstanding;
  });
}

/** Aporte na meta; marca como atingida quando chega ao alvo. */
export async function contributeToGoal(userId: string, goalId: string, amount: number, date: string) {
  if (!(amount > 0)) throw new FinanceError("Informe um valor maior que zero.");
  return db.$transaction(async (tx) => {
    const g = await tx.financialGoal.findFirst({ where: { id: goalId, userId } });
    if (!g) throw new FinanceError("Meta não encontrada.");
    await tx.goalContribution.create({ data: { userId, goalId, amount: dbAmount(amount), date: new Date(date) } });
    const current = Number(g.currentAmount) + amount;
    const achieved = !g.achievedAt && current >= Number(g.targetAmount);
    await tx.financialGoal.update({ where: { id: goalId }, data: { currentAmount: dbAmount(current), achievedAt: achieved ? new Date() : g.achievedAt } });
    if (achieved) await tx.notification.create({ data: { userId, type: "GOAL_REACHED", title: `Meta atingida: ${g.name}`, body: "Parabéns! O valor-alvo foi alcançado.", link: "/financas/metas", dedupeKey: `goal:${goalId}:reached` } });
    await record(tx, userId, "goal.contribution", "FinancialGoal", goalId, { amount, current, achieved });
    return { current, achieved };
  });
}
