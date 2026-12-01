import "server-only";
import { splitInstallments } from "@/lib/finance/installments";
import { dbAmount } from "@/lib/finance/money";
import { dateOnly } from "@/lib/tz";
import { db } from "@/server/db";
import { assertOwned, FinanceError, record, type Tx } from "./common";
import { ensureInvoice, recalcInvoice } from "./invoices";

export type TxInput = {
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  description: string;
  amount: number;
  date: string;
  status: "PAID" | "PENDING";
  categoryId: string | null;
  accountId: string | null;
  transferAccountId: string | null;
  creditCardId: string | null;
  projectId: string | null;
  scope: "PERSONAL" | "BUSINESS";
  incomeKind: "SALARY" | "COMMISSION" | "BONUS" | "SALE" | "OTHER" | null;
  notes: string | null;
  installments: number;
};

function validate(i: TxInput) {
  if (!(i.amount > 0)) throw new FinanceError("Informe um valor maior que zero.");
  if (!i.description.trim()) throw new FinanceError("Informe a descrição.");
  if (i.type === "TRANSFER") {
    if (!i.accountId || !i.transferAccountId) throw new FinanceError("Escolha a conta de origem e a de destino.");
    if (i.accountId === i.transferAccountId) throw new FinanceError("Origem e destino precisam ser contas diferentes.");
    if (i.creditCardId) throw new FinanceError("Transferência não usa cartão.");
  }
  if (i.type === "INCOME" && i.creditCardId) throw new FinanceError("Receita não pode ir para cartão de crédito.");
  if (i.installments > 1 && i.type !== "EXPENSE") throw new FinanceError("Só despesas podem ser parceladas.");
}

async function projectCostCenter(tx: Tx, userId: string, projectId: string | null) {
  if (!projectId) return null;
  const cc = await tx.costCenter.findFirst({ where: { userId, projectId }, select: { id: true } });
  return cc?.id ?? null;
}

/** Cria um lançamento (ou N parcelas). Compras no cartão entram na fatura certa. */
export async function createTransaction(userId: string, i: TxInput, today: string) {
  validate(i);
  return db.$transaction(async (tx) => {
    await assertOwned(tx, userId, i);
    const costCenterId = await projectCostCenter(tx, userId, i.projectId);
    const scope = i.projectId ? "BUSINESS" : i.scope;
    const card = i.creditCardId ? await tx.creditCard.findFirstOrThrow({ where: { id: i.creditCardId, userId } }) : null;
    const parts = splitInstallments(i.amount, Math.max(1, i.installments), i.date);
    const plan = parts.length > 1 ? await tx.installmentPlan.create({ data: {
      userId, description: i.description, totalAmount: dbAmount(i.amount), installmentCount: parts.length, firstDate: new Date(i.date), creditCardId: card?.id ?? null, categoryId: i.categoryId,
    } }) : null;

    const ids: string[] = []; const invoices = new Set<string>();
    for (const p of parts) {
      const invoiceId = card ? await ensureInvoice(tx, userId, card, p.date) : null;
      if (invoiceId) invoices.add(invoiceId);
      const t = await tx.transaction.create({ data: {
        userId, type: i.type, description: parts.length > 1 ? `${i.description} (${p.number}/${p.total})` : i.description,
        amount: dbAmount(p.amount), date: new Date(p.date),
        // no cartão, a compra fica pendente até a fatura ser paga; parcelas futuras ficam pendentes
        status: card ? "PENDING" : p.number === 1 ? i.status : "PENDING",
        settledAt: !card && p.number === 1 && i.status === "PAID" ? new Date(p.date) : null,
        categoryId: i.type === "TRANSFER" ? null : i.categoryId, accountId: card ? null : i.accountId, transferAccountId: i.type === "TRANSFER" ? i.transferAccountId : null,
        creditCardId: card?.id ?? null, invoiceId, projectId: i.projectId, costCenterId, scope, incomeKind: i.type === "INCOME" ? i.incomeKind : null,
        notes: i.notes, installmentPlanId: plan?.id ?? null, installmentNumber: plan ? p.number : null, source: "MANUAL",
      } });
      ids.push(t.id);
    }
    for (const inv of invoices) await recalcInvoice(tx, inv, today);
    await record(tx, userId, "transaction.created", "Transaction", ids[0], { ids, amount: i.amount, type: i.type, installments: parts.length, projectId: i.projectId });
    return { ids };
  });
}

/** Edita um lançamento (uma parcela por vez). Mudar data ou cartão reposiciona a fatura. */
export async function updateTransaction(userId: string, id: string, i: Omit<TxInput, "installments">, today: string) {
  validate({ ...i, installments: 1 });
  return db.$transaction(async (tx) => {
    const before = await tx.transaction.findFirst({ where: { id, userId, deletedAt: null } });
    if (!before) throw new FinanceError("Lançamento não encontrado.");
    if (before.type === "INVOICE_PAYMENT") throw new FinanceError("Pagamentos de fatura são alterados pela tela do cartão.");
    await assertOwned(tx, userId, i);
    const card = i.creditCardId ? await tx.creditCard.findFirstOrThrow({ where: { id: i.creditCardId, userId } }) : null;
    const invoiceId = card ? await ensureInvoice(tx, userId, card, i.date) : null;
    const costCenterId = await projectCostCenter(tx, userId, i.projectId);
    await tx.transaction.update({ where: { id }, data: {
      type: i.type, description: i.description, amount: dbAmount(i.amount), date: new Date(i.date),
      status: card ? (before.invoiceId === invoiceId ? before.status : "PENDING") : i.status,
      settledAt: !card && i.status === "PAID" ? (before.settledAt ?? new Date(i.date)) : null,
      categoryId: i.type === "TRANSFER" ? null : i.categoryId, accountId: card ? null : i.accountId, transferAccountId: i.type === "TRANSFER" ? i.transferAccountId : null,
      creditCardId: card?.id ?? null, invoiceId, projectId: i.projectId, costCenterId, scope: i.projectId ? "BUSINESS" : i.scope,
      incomeKind: i.type === "INCOME" ? i.incomeKind : null, notes: i.notes,
    } });
    for (const inv of new Set([before.invoiceId, invoiceId].filter(Boolean) as string[])) await recalcInvoice(tx, inv, today);
    await record(tx, userId, "transaction.updated", "Transaction", id, { amount: i.amount, date: i.date }, { amount: before.amount.toString(), date: dateOnly(before.date) });
  });
}

export async function setTransactionStatus(userId: string, id: string, status: "PAID" | "PENDING") {
  return db.$transaction(async (tx) => {
    const t = await tx.transaction.findFirst({ where: { id, userId, deletedAt: null } });
    if (!t) throw new FinanceError("Lançamento não encontrado.");
    if (t.creditCardId) throw new FinanceError("Compras no cartão são quitadas ao pagar a fatura.");
    await tx.transaction.update({ where: { id }, data: { status, settledAt: status === "PAID" ? new Date() : null } });
    await record(tx, userId, "transaction.status", "Transaction", id, { status });
  });
}

/** Lixeira (exclusão definitiva só em Ajustes, com confirmação). `all` = todas as parcelas. */
export async function trashTransaction(userId: string, id: string, all: boolean, today: string) {
  return db.$transaction(async (tx) => {
    const t = await tx.transaction.findFirst({ where: { id, userId, deletedAt: null } });
    if (!t) throw new FinanceError("Lançamento não encontrado.");
    if (t.type === "INVOICE_PAYMENT") throw new FinanceError("Pagamentos de fatura não podem ir para a lixeira por aqui.");
    const where = all && t.installmentPlanId ? { userId, installmentPlanId: t.installmentPlanId, deletedAt: null } : { id, userId };
    const affected = await tx.transaction.findMany({ where, select: { id: true, invoiceId: true } });
    await tx.transaction.updateMany({ where, data: { deletedAt: new Date() } });
    for (const inv of new Set(affected.map((a) => a.invoiceId).filter(Boolean) as string[])) await recalcInvoice(tx, inv, today);
    await record(tx, userId, "transaction.trashed", "Transaction", id, { count: affected.length });
    return affected.length;
  });
}
