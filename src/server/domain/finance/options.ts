import "server-only";
import { db } from "@/server/db";
import type { Options } from "@/components/finance/transaction-form";

/** Listas dos formulários (somente do usuário logado). */
export async function financeOptions(userId: string): Promise<Options> {
  const [accounts, cards, categories, projects] = await Promise.all([
    db.financialAccount.findMany({ where: { userId, isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.creditCard.findMany({ where: { userId, isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.category.findMany({ where: { userId, isArchived: false }, select: { id: true, name: true, kind: true }, orderBy: { name: "asc" } }),
    db.project.findMany({ where: { userId, deletedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  return { accounts, cards, categories, projects };
}
