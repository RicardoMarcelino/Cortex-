import "server-only";
import { addMonthsKeepDay } from "@/lib/finance/dates";
import { dbAmount } from "@/lib/finance/money";
import { dateOnly } from "@/lib/tz";
import { db } from "@/server/db";
import { assertOwned, FinanceError, record } from "./common";

export type BillInput = { description: string; amount: number; dueDate: string; categoryId: string | null; accountId: string | null; projectId: string | null; repeatMonthly: boolean; reminderDaysBefore: number };

export async function createBill(userId: string, i: BillInput) {
  if (!(i.amount > 0)) throw new FinanceError("Informe um valor maior que zero.");
  if (!i.description.trim()) throw new FinanceError("Informe a descrição.");
  return db.$transaction(async (tx) => {
    await assertOwned(tx, userId, i);
    const rule = i.repeatMonthly ? await tx.recurringRule.create({ data: {
      userId, description: i.description, type: "EXPENSE", amount: dbAmount(i.amount), frequency: "MONTHLY", dayOfMonth: Number(i.dueDate.slice(8, 10)),
      startDate: new Date(i.dueDate), nextRunDate: new Date(addMonthsKeepDay(i.dueDate, 1)), categoryId: i.categoryId, accountId: i.accountId,
    } }) : null;
    const bill = await tx.bill.create({ data: {
      userId, description: i.description, amount: dbAmount(i.amount), dueDate: new Date(i.dueDate), categoryId: i.categoryId, accountId: i.accountId,
      projectId: i.projectId, recurringRuleId: rule?.id ?? null, reminderDaysBefore: i.reminderDaysBefore,
    } });
    await record(tx, userId, "bill.created", "Bill", bill.id, { amount: i.amount, dueDate: i.dueDate, monthly: i.repeatMonthly });
    return bill.id;
  });
}

/**
 * "Paguei": registra a despesa paga na conta escolhida, marca a conta como paga
 * e, se ela se repete, já cria a do próximo mês. Tudo ou nada.
 */
export async function payBill(userId: string, billId: string, accountId: string | null, paidOn: string) {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findFirst({ where: { id: billId, userId, deletedAt: null }, include: { recurringRule: true, project: { select: { costCenter: { select: { id: true } } } } } });
    if (!bill) throw new FinanceError("Conta não encontrada.");
    if (bill.status === "PAID") throw new FinanceError("Esta conta já está paga.");
    const acc = accountId ?? bill.accountId;
    if (!acc) throw new FinanceError("Escolha de qual conta saiu o pagamento.");
    await assertOwned(tx, userId, { accountId: acc });
    const t = await tx.transaction.create({ data: {
      userId, type: "EXPENSE", status: "PAID", description: bill.description, amount: bill.amount, date: new Date(paidOn), settledAt: new Date(paidOn),
      categoryId: bill.categoryId, accountId: acc, projectId: bill.projectId, costCenterId: bill.project?.costCenter?.id ?? null,
      scope: bill.projectId ? "BUSINESS" : "PERSONAL", recurringRuleId: bill.recurringRuleId, source: "BILL",
    } });
    await tx.bill.update({ where: { id: bill.id }, data: { status: "PAID", paidAt: new Date(paidOn), paidTransactionId: t.id } });
    let nextId: string | null = null;
    if (bill.recurringRule?.isActive) {
      const nextDue = addMonthsKeepDay(dateOnly(bill.dueDate), 1);
      const exists = await tx.bill.findFirst({ where: { userId, recurringRuleId: bill.recurringRuleId, dueDate: new Date(nextDue), deletedAt: null } });
      if (!exists) {
        const n = await tx.bill.create({ data: {
          userId, description: bill.description, amount: bill.recurringRule.amount, dueDate: new Date(nextDue), categoryId: bill.categoryId, accountId: bill.accountId,
          projectId: bill.projectId, recurringRuleId: bill.recurringRuleId, reminderDaysBefore: bill.reminderDaysBefore,
        } });
        nextId = n.id;
        await tx.recurringRule.update({ where: { id: bill.recurringRule.id }, data: { nextRunDate: new Date(addMonthsKeepDay(nextDue, 1)) } });
      }
    }
    await record(tx, userId, "bill.paid", "Bill", bill.id, { transactionId: t.id, nextBillId: nextId });
    return { transactionId: t.id, nextBillId: nextId };
  });
}

export async function trashBill(userId: string, billId: string, stopRepeating: boolean) {
  return db.$transaction(async (tx) => {
    const bill = await tx.bill.findFirst({ where: { id: billId, userId, deletedAt: null } });
    if (!bill) throw new FinanceError("Conta não encontrada.");
    await tx.bill.update({ where: { id: billId }, data: { deletedAt: new Date() } });
    if (stopRepeating && bill.recurringRuleId) await tx.recurringRule.update({ where: { id: bill.recurringRuleId }, data: { isActive: false } });
    await record(tx, userId, "bill.trashed", "Bill", billId, { stopRepeating });
  });
}
