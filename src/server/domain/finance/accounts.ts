import "server-only";
import { db } from "@/server/db";

export type AccountBalance = { id: string; name: string; type: string; institution: string | null; isActive: boolean; isDemo: boolean; openingBalance: number; balance: number };

/** Saldo de cada conta: abertura + movimentos pagos desde a data de abertura (mesma regra do dashboard). */
export async function accountBalances(userId: string): Promise<AccountBalance[]> {
  const rows = await db.$queryRaw<{ id: string; name: string; type: string; institution: string | null; is_active: boolean; is_demo: boolean; opening_balance: string; balance: string }[]>`
    SELECT a.id, a.name, a.type::text, a.institution, a.is_active, a.is_demo, a.opening_balance,
      a.opening_balance + COALESCE((
        SELECT SUM(CASE
          WHEN t.account_id = a.id AND t.type = 'INCOME' THEN t.amount
          WHEN t.account_id = a.id AND t.type = 'EXPENSE' AND t.credit_card_id IS NULL THEN -t.amount
          WHEN t.account_id = a.id AND t.type IN ('INVOICE_PAYMENT', 'TRANSFER') THEN -t.amount
          WHEN t.transfer_account_id = a.id AND t.type = 'TRANSFER' THEN t.amount
          ELSE 0 END)
        FROM transactions t
        WHERE t.user_id = ${userId} AND t.deleted_at IS NULL AND t.status = 'PAID' AND t.date >= a.opening_date
          AND (t.account_id = a.id OR t.transfer_account_id = a.id)
      ), 0) AS balance
    FROM financial_accounts a WHERE a.user_id = ${userId}
    ORDER BY a.is_active DESC, a.created_at`;
  return rows.map((r) => ({ id: r.id, name: r.name, type: r.type, institution: r.institution, isActive: r.is_active, isDemo: r.is_demo, openingBalance: Number(r.opening_balance), balance: Number(r.balance) }));
}
