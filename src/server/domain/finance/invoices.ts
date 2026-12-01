import "server-only";
import { invoiceFor, invoiceStatus } from "@/lib/finance/invoice-cycle";
import { dbAmount } from "@/lib/finance/money";
import { dateOnly } from "@/lib/tz";
import { FinanceError, record, type Tx } from "./common";

/** Fatura em que cai uma compra (cria se ainda não existir). */
export async function ensureInvoice(tx: Tx, userId: string, card: { id: string; closingDay: number; dueDay: number }, purchaseDate: string) {
  const c = invoiceFor(purchaseDate, card.closingDay, card.dueDay);
  const inv = await tx.cardInvoice.upsert({
    where: { creditCardId_referenceMonth: { creditCardId: card.id, referenceMonth: new Date(c.referenceMonth) } },
    create: { userId, creditCardId: card.id, referenceMonth: new Date(c.referenceMonth), closingDate: new Date(c.closingDate), dueDate: new Date(c.dueDate) },
    update: {},
  });
  return inv.id;
}

/** Recalcula total e situação da fatura a partir das compras ligadas a ela. */
export async function recalcInvoice(tx: Tx, invoiceId: string, today: string) {
  const inv = await tx.cardInvoice.findUnique({ where: { id: invoiceId } });
  if (!inv) return;
  const agg = await tx.transaction.aggregate({ where: { invoiceId, deletedAt: null, status: { not: "CANCELED" }, type: "EXPENSE" }, _sum: { amount: true } });
  const total = Number(agg._sum.amount ?? 0);
  const status = invoiceStatus(today, dateOnly(inv.closingDate), dateOnly(inv.dueDate), total, Number(inv.paidAmount));
  await tx.cardInvoice.update({ where: { id: invoiceId }, data: { totalAmount: dbAmount(total), status } });
}

/**
 * Pagar fatura: cria um lançamento INVOICE_PAYMENT saindo da conta escolhida
 * (é ele que tira o dinheiro do saldo) e marca as compras como pagas.
 */
export async function payInvoice(tx: Tx, userId: string, invoiceId: string, accountId: string, amount: number, date: string, today: string) {
  const inv = await tx.cardInvoice.findFirst({ where: { id: invoiceId, userId }, include: { creditCard: true } });
  if (!inv) throw new FinanceError("Fatura não encontrada.");
  const remaining = Number(inv.totalAmount) - Number(inv.paidAmount);
  if (remaining <= 0) throw new FinanceError("Esta fatura não tem saldo a pagar.");
  if (amount <= 0 || amount > remaining + 0.004) throw new FinanceError(`O valor deve ser entre R$ 0,01 e ${remaining.toFixed(2).replace(".", ",")}.`);
  const payment = await tx.transaction.create({ data: {
    userId, type: "INVOICE_PAYMENT", status: "PAID", description: `Pagamento fatura ${inv.creditCard.name}`, amount: dbAmount(amount),
    date: new Date(date), settledAt: new Date(date), accountId, creditCardId: inv.creditCardId, source: "MANUAL",
  } });
  const paid = Number(inv.paidAmount) + amount;
  const full = paid >= Number(inv.totalAmount) - 0.004;
  await tx.cardInvoice.update({ where: { id: inv.id }, data: { paidAmount: dbAmount(paid), status: full ? "PAID" : inv.status, paymentTransactionId: inv.paymentTransactionId ?? payment.id } });
  if (full) await tx.transaction.updateMany({ where: { invoiceId: inv.id, userId, status: "PENDING" }, data: { status: "PAID", settledAt: new Date(date) } });
  await record(tx, userId, "invoice.paid", "CardInvoice", inv.id, { amount, accountId, full });
  await recalcInvoice(tx, inv.id, today);
  return { paymentId: payment.id, full };
}
