import "server-only";
import { db } from "@/server/db";
import { addMonths, monthStart } from "@/lib/tz";

export type MonthTotals = { income: number; expense: number; pendingIncome: number; pendingExpense: number };

/**
 * Saldo disponível = soma, por conta ativa, do saldo de abertura
 * + receitas pagas − despesas pagas fora do cartão − pagamentos de fatura
 * ± transferências entre contas. Só contam movimentos a partir da data de abertura da conta.
 */
export async function availableBalance(userId: string): Promise<{ total: number; accounts: number }> {
  const rows = await db.$queryRaw<{ total: string | null; accounts: bigint }[]>`
    WITH acc AS (
      SELECT id, opening_balance, opening_date FROM financial_accounts
      WHERE user_id = ${userId} AND is_active
    ),
    mov AS (
      SELECT t.account_id AS acc_id,
        CASE
          WHEN t.type = 'INCOME' THEN t.amount
          WHEN t.type = 'EXPENSE' AND t.credit_card_id IS NULL THEN -t.amount
          WHEN t.type = 'INVOICE_PAYMENT' THEN -t.amount
          WHEN t.type = 'TRANSFER' THEN -t.amount
          ELSE 0
        END AS delta, t.date
      FROM transactions t
      WHERE t.user_id = ${userId} AND t.deleted_at IS NULL AND t.status = 'PAID' AND t.account_id IS NOT NULL
      UNION ALL
      SELECT t.transfer_account_id, t.amount, t.date
      FROM transactions t
      WHERE t.user_id = ${userId} AND t.deleted_at IS NULL AND t.status = 'PAID' AND t.type = 'TRANSFER' AND t.transfer_account_id IS NOT NULL
    )
    SELECT (SELECT COALESCE(SUM(opening_balance), 0) FROM acc)
         + COALESCE((SELECT SUM(m.delta) FROM mov m JOIN acc a ON a.id = m.acc_id WHERE m.date >= a.opening_date), 0) AS total,
           (SELECT COUNT(*) FROM acc) AS accounts`;
  return { total: Number(rows[0]?.total ?? 0), accounts: Number(rows[0]?.accounts ?? 0) };
}

/**
 * Totais do mês (regime de competência, pela data do lançamento):
 * - receitas = INCOME pagas; pendentes à parte
 * - despesas = EXPENSE pagas + compras no cartão (mesmo com fatura em aberto); pendentes fora do cartão à parte
 * Transferências e pagamentos de fatura não são despesa (evita contar a compra duas vezes).
 */
export async function monthTotals(userId: string, anyDayOfMonth: string): Promise<MonthTotals> {
  const start = new Date(monthStart(anyDayOfMonth));
  const end = new Date(addMonths(anyDayOfMonth, 1));
  const rows = await db.$queryRaw<{ income: string; expense: string; p_income: string; p_expense: string }[]>`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE type = 'INCOME' AND status = 'PAID'), 0) AS income,
      COALESCE(SUM(amount) FILTER (WHERE type = 'EXPENSE' AND (status = 'PAID' OR (credit_card_id IS NOT NULL AND status <> 'CANCELED'))), 0) AS expense,
      COALESCE(SUM(amount) FILTER (WHERE type = 'INCOME' AND status = 'PENDING'), 0) AS p_income,
      COALESCE(SUM(amount) FILTER (WHERE type = 'EXPENSE' AND status = 'PENDING' AND credit_card_id IS NULL), 0) AS p_expense
    FROM transactions
    WHERE user_id = ${userId} AND deleted_at IS NULL AND date >= ${start}::date AND date < ${end}::date`;
  const r = rows[0];
  return { income: Number(r.income), expense: Number(r.expense), pendingIncome: Number(r.p_income), pendingExpense: Number(r.p_expense) };
}
