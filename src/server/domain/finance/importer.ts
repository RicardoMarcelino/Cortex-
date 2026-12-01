import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { suggestCategory } from "@/lib/finance/categorize";
import { dbAmount } from "@/lib/finance/money";
import { decodeStatement, parseStatement, rowFingerprint, type CsvMapping } from "@/lib/finance/statement";
import { merchantKey, normalize } from "@/lib/finance/text";
import { db } from "@/server/db";
import { FinanceError, record } from "./common";
import { ensureInvoice, recalcInvoice } from "./invoices";

export type PreviewRow = {
  line: number; date: string; description: string; amount: number; externalId: string;
  type: "INCOME" | "EXPENSE"; categoryId: string | null; duplicate: boolean; skip: boolean; reason: string | null;
};

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Passo 1: lê o arquivo e monta a pré-visualização (nada é lançado ainda).
 * Marca duplicadas (já importadas antes) e sugere a categoria de cada linha.
 */
export async function previewImport(userId: string, target: { accountId: string | null; creditCardId: string | null }, fileName: string, bytes: Uint8Array, mapping?: CsvMapping) {
  if (bytes.byteLength === 0) throw new FinanceError("Arquivo vazio.");
  if (bytes.byteLength > MAX_BYTES) throw new FinanceError("Arquivo maior que 2 MB.");
  if (!target.accountId === !target.creditCardId) throw new FinanceError("Escolha uma conta OU um cartão de destino.");
  const owned = target.accountId
    ? await db.financialAccount.findFirst({ where: { id: target.accountId, userId } })
    : await db.creditCard.findFirst({ where: { id: target.creditCardId!, userId } });
  if (!owned) throw new FinanceError("Destino não encontrado.");

  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const already = await db.importBatch.findFirst({ where: { userId, fileHash, status: "IMPORTED" } });
  if (already) throw new FinanceError(`Este arquivo já foi importado em ${already.createdAt.toLocaleDateString("pt-BR")}.`);

  const text = decodeStatement(bytes);
  const parsed = parseStatement(fileName, text, mapping);
  if (!parsed.rows.length) throw new FinanceError(parsed.errors[0]?.message ?? "Nenhum lançamento encontrado no arquivo.");

  const [categories, history] = await Promise.all([
    db.category.findMany({ where: { userId, isArchived: false }, select: { id: true, name: true, kind: true } }),
    db.transaction.findMany({ where: { userId, deletedAt: null, categoryId: { not: null } }, select: { description: true, categoryId: true }, orderBy: { date: "desc" }, take: 2000 }),
  ]);
  const learned = new Map<string, string>();
  for (const h of history) { const k = merchantKey(h.description); if (k && !learned.has(k)) learned.set(k, h.categoryId!); }

  const seen = new Map<string, number>();
  const isCard = Boolean(target.creditCardId);
  const rows: PreviewRow[] = parsed.rows.map((r) => {
    const base = `${r.date}|${r.amount}|${normalize(r.description)}`;
    const occ = seen.get(base) ?? 0; seen.set(base, occ + 1);
    const externalId = r.externalId ? `fitid:${r.externalId}` : rowFingerprint(r, occ);
    // no cartão: valores positivos são compras; negativos são pagamentos/estornos (ignorados)
    const type: "INCOME" | "EXPENSE" = isCard ? "EXPENSE" : r.amount > 0 ? "INCOME" : "EXPENSE";
    const skip = isCard && r.amount < 0;
    const cat = suggestCategory(r.description, type, categories, learned, merchantKey(r.description));
    return { line: r.line, date: r.date, description: r.description.slice(0, 200), amount: Math.abs(r.amount), externalId, type, categoryId: cat?.id ?? null, duplicate: false, skip, reason: skip ? "Pagamento ou estorno do cartão" : null };
  });

  const existing = await db.transaction.findMany({
    where: { userId, externalId: { in: rows.map((r) => r.externalId) }, ...(target.accountId ? { accountId: target.accountId } : { creditCardId: target.creditCardId }) },
    select: { externalId: true },
  });
  const dup = new Set(existing.map((e) => e.externalId));
  for (const r of rows) if (dup.has(r.externalId)) { r.duplicate = true; r.skip = true; r.reason = "Já importado antes"; }

  const batch = await db.importBatch.create({ data: {
    userId, accountId: target.accountId, format: parsed.format, fileName: fileName.slice(0, 200), fileHash: `p${Date.now().toString(36)}:${fileHash.slice(0, 50)}`, status: "PREVIEW", // hash provisório (o real entra ao confirmar)
    rowsTotal: rows.length, rowsDuplicate: rows.filter((r) => r.duplicate).length, rowsSkipped: parsed.errors.length,
    columnMapping: (parsed.mapping ?? null) as Prisma.InputJsonValue, preview: { rows, errors: parsed.errors, creditCardId: target.creditCardId, realHash: fileHash } as unknown as Prisma.InputJsonValue,
  } });
  return { batchId: batch.id, rows, errors: parsed.errors };
}

/** Passo 2: grava as linhas confirmadas. Linhas duplicadas nunca entram (índice único no banco). */
export async function commitImport(userId: string, batchId: string, overrides: Record<number, { categoryId: string | null; include: boolean }>, today: string) {
  const batch = await db.importBatch.findFirst({ where: { id: batchId, userId, status: "PREVIEW" } });
  if (!batch) throw new FinanceError("Pré-visualização não encontrada ou já importada.");
  const p = batch.preview as unknown as { rows: PreviewRow[]; creditCardId: string | null; realHash: string };
  const categories = new Set((await db.category.findMany({ where: { userId }, select: { id: true } })).map((c) => c.id));
  const chosen = p.rows.filter((r) => !r.duplicate && (overrides[r.line]?.include ?? !r.skip));

  return db.$transaction(async (tx) => {
    const card = p.creditCardId ? await tx.creditCard.findFirstOrThrow({ where: { id: p.creditCardId, userId } }) : null;
    const invoices = new Set<string>();
    let imported = 0;
    for (const r of chosen) {
      const categoryId = overrides[r.line]?.categoryId !== undefined ? overrides[r.line].categoryId : r.categoryId;
      const invoiceId = card ? await ensureInvoice(tx, userId, card, r.date) : null;
      if (invoiceId) invoices.add(invoiceId);
      const res = await tx.transaction.createMany({ data: [{
        userId, type: r.type, status: card ? "PENDING" : "PAID", description: r.description, amount: dbAmount(r.amount), date: new Date(r.date), settledAt: card ? null : new Date(r.date),
        categoryId: categoryId && categories.has(categoryId) ? categoryId : null, accountId: card ? null : batch.accountId, creditCardId: card?.id ?? null, invoiceId,
        externalId: r.externalId, importBatchId: batch.id, source: batch.format === "OFX" ? "IMPORT_OFX" : "IMPORT_CSV",
      }], skipDuplicates: true });
      imported += res.count;
    }
    for (const inv of invoices) await recalcInvoice(tx, inv, today);
    await tx.importBatch.update({ where: { id: batch.id }, data: { status: "IMPORTED", rowsImported: imported, fileHash: p.realHash, completedAt: new Date() } });
    await record(tx, userId, "import.committed", "ImportBatch", batch.id, { imported, file: batch.fileName });
    return imported;
  });
}

/** Desfaz uma importação: remove os lançamentos criados por ela. */
export async function revertImport(userId: string, batchId: string, today: string) {
  return db.$transaction(async (tx) => {
    const batch = await tx.importBatch.findFirst({ where: { id: batchId, userId, status: "IMPORTED" } });
    if (!batch) throw new FinanceError("Importação não encontrada.");
    const txs = await tx.transaction.findMany({ where: { userId, importBatchId: batchId }, select: { invoiceId: true } });
    const { count } = await tx.transaction.deleteMany({ where: { userId, importBatchId: batchId } });
    for (const inv of new Set(txs.map((t) => t.invoiceId).filter(Boolean) as string[])) await recalcInvoice(tx, inv, today);
    await tx.importBatch.update({ where: { id: batchId }, data: { status: "REVERTED", fileHash: `r${Date.now().toString(36)}:${batch.fileHash.slice(0, 50)}` } }); // libera o arquivo para nova importação
    await record(tx, userId, "import.reverted", "ImportBatch", batchId, { removed: count });
    return count;
  });
}
