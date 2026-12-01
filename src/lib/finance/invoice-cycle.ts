import { dayInMonth, ymAdd } from "./dates";

export type InvoiceCycle = { referenceMonth: string; closingDate: string; dueDate: string };

/**
 * Em qual fatura cai uma compra no cartão.
 * Compra até o dia do fechamento (inclusive) entra na fatura que fecha naquele mês;
 * depois do fechamento, vai para a do mês seguinte. O vencimento cai no mesmo mês
 * do fechamento se o dia de vencimento for maior que o de fechamento; senão, no mês seguinte.
 */
export function invoiceFor(purchaseDate: string, closingDay: number, dueDay: number): InvoiceCycle {
  const ym = purchaseDate.slice(0, 7);
  const day = Number(purchaseDate.slice(8, 10));
  const closingThisMonth = dayInMonth(ym, closingDay);
  const closeYm = Number(closingThisMonth.slice(8, 10)) >= day ? ym : ymAdd(ym, 1);
  const closingDate = dayInMonth(closeYm, closingDay);
  const dueYm = dueDay > closingDay ? closeYm : ymAdd(closeYm, 1);
  return { referenceMonth: `${closeYm}-01`, closingDate, dueDate: dayInMonth(dueYm, dueDay) };
}

export type InvoiceStatus = "OPEN" | "CLOSED" | "PAID" | "OVERDUE";

/** Situação da fatura a partir das datas e do quanto já foi pago. */
export function invoiceStatus(today: string, closingDate: string, dueDate: string, total: number, paid: number): InvoiceStatus {
  if (total > 0 && paid >= total - 0.004) return "PAID";
  if (total <= 0 && today > closingDate) return "PAID";
  if (today > dueDate) return "OVERDUE";
  if (today > closingDate) return "CLOSED";
  return "OPEN";
}
