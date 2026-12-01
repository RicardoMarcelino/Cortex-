import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export type Tx = Prisma.TransactionClient;
export class FinanceError extends Error {}

/** Garante que cada id informado pertence ao usuário (impede usar conta/cartão/projeto de outra pessoa). */
export async function assertOwned(tx: Tx, userId: string, refs: { accountId?: string | null; transferAccountId?: string | null; creditCardId?: string | null; categoryId?: string | null; projectId?: string | null; billId?: string | null }) {
  const checks: Promise<unknown>[] = [];
  const need = (ok: unknown, label: string) => { if (!ok) throw new FinanceError(`${label} não encontrado(a).`); };
  if (refs.accountId) checks.push(tx.financialAccount.findFirst({ where: { id: refs.accountId, userId } }).then((r) => need(r, "Conta")));
  if (refs.transferAccountId) checks.push(tx.financialAccount.findFirst({ where: { id: refs.transferAccountId, userId } }).then((r) => need(r, "Conta de destino")));
  if (refs.creditCardId) checks.push(tx.creditCard.findFirst({ where: { id: refs.creditCardId, userId } }).then((r) => need(r, "Cartão")));
  if (refs.categoryId) checks.push(tx.category.findFirst({ where: { id: refs.categoryId, userId } }).then((r) => need(r, "Categoria")));
  if (refs.projectId) checks.push(tx.project.findFirst({ where: { id: refs.projectId, userId, deletedAt: null } }).then((r) => need(r, "Projeto")));
  await Promise.all(checks);
}

/** Auditoria + evento de domínio (outbox) na mesma transação do banco. */
export async function record(tx: Tx, userId: string, action: string, entityType: string, entityId: string | null, after?: Prisma.InputJsonValue, before?: Prisma.InputJsonValue) {
  await tx.auditLog.create({ data: { userId, actor: "USER", action, entityType, entityId, after, before } });
  await tx.domainEvent.create({ data: { userId, type: action, entityType, entityId: entityId ?? "-", payload: after ?? {} } });
}

export { db };
