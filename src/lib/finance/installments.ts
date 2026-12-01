import { addMonthsKeepDay } from "./dates";

export type Installment = { number: number; total: number; amount: number; date: string };

/** Divide o total em N parcelas mensais. Centavos que sobram vão para a 1ª parcela. */
export function splitInstallments(total: number, count: number, firstDate: string): Installment[] {
  if (!Number.isFinite(total) || total <= 0) throw new Error("Valor inválido");
  if (!Number.isInteger(count) || count < 1 || count > 72) throw new Error("Quantidade de parcelas inválida (1 a 72)");
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  const rest = cents - base * count;
  return Array.from({ length: count }, (_, i) => ({
    number: i + 1, total: count, amount: (base + (i === 0 ? rest : 0)) / 100, date: addMonthsKeepDay(firstDate, i),
  }));
}
