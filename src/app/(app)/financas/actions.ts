"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/(app)/actions";
import { currentUser } from "@/server/session-user";
import { db } from "@/server/db";
import { FinanceError, record } from "@/server/domain/finance/common";
import { createTransaction, setTransactionStatus, trashTransaction, updateTransaction } from "@/server/domain/finance/transactions";
import { createBill, payBill, trashBill } from "@/server/domain/finance/bills";
import { payInvoice } from "@/server/domain/finance/invoices";
import { commitImport, previewImport, revertImport } from "@/server/domain/finance/importer";
import { contributeToGoal, payDebt, snapshotNetWorth, updateInvestmentValue } from "@/server/domain/finance/wealth";
import { parseMoney, dbAmount } from "@/lib/finance/money";
import { addMonthsKeepDay } from "@/lib/finance/dates";

const ok = (message: string): FormState => ({ ok: true, message, at: Date.now() });
const fail = (error: string): FormState => ({ ok: false, error, at: Date.now() });
const refresh = () => revalidatePath("/", "layout");

/** Converte erros conhecidos em mensagem; erros inesperados viram mensagem genérica (detalhe só no log). */
async function run(fn: () => Promise<string>): Promise<FormState> {
  try { return ok(await fn()); }
  catch (e) {
    if (e instanceof FinanceError || e instanceof z.ZodError) return fail(e instanceof z.ZodError ? e.issues[0]?.message ?? "Dados inválidos." : e.message);
    if (e instanceof Error && e.message.includes("Sessão expirada")) return fail(e.message);
    console.error("[cortex] finanças", e);
    return fail("Não foi possível salvar agora. Tente novamente.");
  }
}

const id = z.string().cuid().nullable().or(z.literal("").transform(() => null));
const optId = (f: FormData, k: string) => { const v = String(f.get(k) ?? ""); return v ? v : null; };
const money = (label: string) => z.string().transform((v, ctx) => { const n = parseMoney(v); if (!(n > 0)) { ctx.addIssue({ code: "custom", message: `${label}: informe um valor maior que zero (ex.: 150 ou 1.234,56).` }); return z.NEVER; } return n; });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");

// ------------------------------------------------------------------ lançamentos
const txSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE", "TRANSFER"]),
  description: z.string().trim().min(1, "Informe a descrição.").max(200),
  amount: money("Valor"),
  date,
  status: z.enum(["PAID", "PENDING"]).default("PAID"),
  categoryId: id, accountId: id, transferAccountId: id, creditCardId: id, projectId: id,
  scope: z.enum(["PERSONAL", "BUSINESS"]).default("PERSONAL"),
  incomeKind: z.enum(["SALARY", "COMMISSION", "BONUS", "SALE", "OTHER"]).nullable().or(z.literal("").transform(() => null)),
  notes: z.string().trim().max(500).transform((v) => v || null),
  installments: z.coerce.number().int().min(1, "Parcelas: mínimo 1.").max(72, "Parcelas: máximo 72.").default(1),
});

export async function saveTransactionAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const origin = String(f.get("origin") ?? ""); // "acc:<id>" | "card:<id>" | ""
    const [kind, ref] = origin.split(":");
    const data = txSchema.parse({
      type: f.get("type"), description: f.get("description") ?? "", amount: f.get("amount") ?? "", date: f.get("date"), status: f.get("status") ?? "PAID",
      categoryId: optId(f, "categoryId"), accountId: kind === "acc" ? ref : null, creditCardId: kind === "card" ? ref : null,
      transferAccountId: optId(f, "transferAccountId"), projectId: optId(f, "projectId"), scope: f.get("scope") ?? "PERSONAL",
      incomeKind: f.get("incomeKind") ?? "", notes: f.get("notes") ?? "", installments: f.get("installments") || 1,
    });
    const editing = optId(f, "id");
    if (editing) {
      await updateTransaction(userId, editing, data, today);
      refresh();
      return "Lançamento atualizado.";
    }
    const { ids } = await createTransaction(userId, data, today);
    refresh();
    return ids.length > 1 ? `${ids.length} parcelas lançadas.` : "Lançamento salvo.";
  });
}

export async function toggleTransactionStatusAction(f: FormData) {
  const { userId } = await currentUser();
  await setTransactionStatus(userId, String(f.get("id")), f.get("status") === "PAID" ? "PENDING" : "PAID").catch(() => undefined);
  refresh();
}

export async function trashTransactionAction(f: FormData) {
  const { userId, today } = await currentUser();
  await trashTransaction(userId, String(f.get("id")), f.get("all") === "1", today).catch(() => undefined);
  refresh();
}

// ------------------------------------------------------------------ contas a pagar
export async function createBillAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const d = z.object({ description: z.string().trim().min(1, "Informe a descrição.").max(200), amount: money("Valor"), dueDate: date }).parse({ description: f.get("description") ?? "", amount: f.get("amount") ?? "", dueDate: f.get("dueDate") });
    await createBill(userId, { ...d, categoryId: optId(f, "categoryId"), accountId: optId(f, "accountId"), projectId: optId(f, "projectId"), repeatMonthly: f.get("repeat") === "on", reminderDaysBefore: Number(f.get("reminder") ?? 2) || 2 });
    refresh();
    return f.get("repeat") === "on" ? "Conta mensal cadastrada." : "Conta cadastrada.";
  });
}

export async function payBillAction(f: FormData) {
  const { userId, today } = await currentUser();
  await payBill(userId, String(f.get("id")), optId(f, "accountId"), String(f.get("paidOn") || today)).catch((e) => console.error(e));
  refresh();
}

export async function trashBillAction(f: FormData) {
  const { userId } = await currentUser();
  await trashBill(userId, String(f.get("id")), f.get("stop") === "1").catch(() => undefined);
  refresh();
}

/** Do Radar: transforma uma despesa recorrente detectada em conta mensal. */
export async function recurringToBillAction(f: FormData) {
  const { userId } = await currentUser();
  const last = String(f.get("lastDate"));
  await createBill(userId, { description: String(f.get("description")).slice(0, 200), amount: Number(f.get("amount")), dueDate: addMonthsKeepDay(last, 1), categoryId: optId(f, "categoryId"), accountId: null, projectId: null, repeatMonthly: true, reminderDaysBefore: 2 }).catch(() => undefined);
  refresh();
}

// ------------------------------------------------------------------ cartões
export async function createCardAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const d = z.object({
      name: z.string().trim().min(1, "Dê um nome ao cartão.").max(60),
      closingDay: z.coerce.number().int().min(1, "Fechamento: dia de 1 a 31.").max(31, "Fechamento: dia de 1 a 31."),
      dueDay: z.coerce.number().int().min(1, "Vencimento: dia de 1 a 31.").max(31, "Vencimento: dia de 1 a 31."),
      lastFourDigits: z.string().regex(/^(\d{4})?$/, "Últimos 4 dígitos: só números.").transform((v) => v || null),
    }).parse({ name: f.get("name") ?? "", closingDay: f.get("closingDay"), dueDay: f.get("dueDay"), lastFourDigits: f.get("last4") ?? "" });
    const limit = parseMoney(String(f.get("limit") ?? "0") || "0");
    const paymentAccountId = optId(f, "paymentAccountId");
    if (paymentAccountId && !(await db.financialAccount.findFirst({ where: { id: paymentAccountId, userId } }))) throw new FinanceError("Conta não encontrada.");
    const card = await db.creditCard.create({ data: { ...d, userId, limitAmount: dbAmount(Number.isNaN(limit) ? 0 : limit), paymentAccountId } });
    await db.$transaction((tx) => record(tx, userId, "card.created", "CreditCard", card.id, { name: d.name }));
    refresh();
    return "Cartão cadastrado.";
  });
}

export async function payInvoiceAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const amount = parseMoney(String(f.get("amount") ?? ""));
    const accountId = optId(f, "accountId");
    if (!accountId) throw new FinanceError("Escolha a conta de onde sai o pagamento.");
    if (!(await db.financialAccount.findFirst({ where: { id: accountId, userId } }))) throw new FinanceError("Conta não encontrada.");
    const r = await db.$transaction((tx) => payInvoice(tx, userId, String(f.get("invoiceId")), accountId, amount, String(f.get("date") || today), today));
    refresh();
    return r.full ? "Fatura paga." : "Pagamento parcial registrado.";
  });
}

export async function archiveCardAction(f: FormData) {
  const { userId } = await currentUser();
  await db.creditCard.updateMany({ where: { id: String(f.get("id")), userId }, data: { isActive: f.get("active") === "1" } });
  refresh();
}

// ------------------------------------------------------------------ cadastros
export async function createAccountAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const d = z.object({
      name: z.string().trim().min(1, "Dê um nome à conta.").max(80),
      type: z.enum(["CHECKING", "SAVINGS", "WALLET", "INVESTMENT", "BUSINESS", "OTHER"]),
      institution: z.string().trim().max(80).transform((v) => v || null),
      scope: z.enum(["PERSONAL", "BUSINESS"]),
    }).parse({ name: f.get("name") ?? "", type: f.get("type"), institution: f.get("institution") ?? "", scope: f.get("scope") ?? "PERSONAL" });
    const raw = String(f.get("openingBalance") ?? "").trim();
    const opening = raw ? parseMoney(raw) : 0;
    if (Number.isNaN(opening)) throw new FinanceError("Saldo atual inválido.");
    const acc = await db.financialAccount.create({ data: { ...d, userId, openingBalance: dbAmount(opening), openingDate: new Date(String(f.get("openingDate") || today)) } });
    await db.$transaction((tx) => record(tx, userId, "account.created", "FinancialAccount", acc.id, { name: d.name, opening }));
    refresh();
    return "Conta cadastrada.";
  });
}

export async function toggleAccountAction(f: FormData) {
  const { userId } = await currentUser();
  await db.financialAccount.updateMany({ where: { id: String(f.get("id")), userId }, data: { isActive: f.get("active") === "1" } });
  refresh();
}

export async function createCategoryAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const d = z.object({ name: z.string().trim().min(1, "Dê um nome à categoria.").max(60), kind: z.enum(["INCOME", "EXPENSE"]), color: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#22d3ee") })
      .parse({ name: f.get("name") ?? "", kind: f.get("kind"), color: f.get("color") });
    const exists = await db.category.findFirst({ where: { userId, name: d.name, kind: d.kind } });
    if (exists) throw new FinanceError("Já existe uma categoria com esse nome.");
    await db.category.create({ data: { ...d, userId } });
    refresh();
    return "Categoria criada.";
  });
}

export async function archiveCategoryAction(f: FormData) {
  const { userId } = await currentUser();
  await db.category.updateMany({ where: { id: String(f.get("id")), userId }, data: { isArchived: f.get("archived") === "1" } });
  refresh();
}

// ------------------------------------------------------------------ importação
export async function importPreviewAction(_: FormState, f: FormData): Promise<FormState> {
  let batchId = "";
  const r = await run(async () => {
    const { userId } = await currentUser();
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new FinanceError("Escolha um arquivo CSV ou OFX.");
    if (!/\.(csv|ofx|txt)$/i.test(file.name)) throw new FinanceError("Formato não suportado. Use CSV ou OFX.");
    const [kind, ref] = String(f.get("target") ?? "").split(":");
    const res = await previewImport(userId, { accountId: kind === "acc" ? ref : null, creditCardId: kind === "card" ? ref : null }, file.name, new Uint8Array(await file.arrayBuffer()));
    batchId = res.batchId;
    return `${res.rows.length} linhas lidas.`;
  });
  if (r.ok) redirect(`/financas/importar?lote=${batchId}`);
  return r;
}

export async function importCommitAction(_: FormState, f: FormData): Promise<FormState> {
  const r = await run(async () => {
    const { userId, today } = await currentUser();
    const lines = f.getAll("line").map(Number);
    const overrides: Record<number, { categoryId: string | null; include: boolean }> = {};
    for (const line of lines) overrides[line] = { include: f.get(`inc-${line}`) === "on", categoryId: optId(f, `cat-${line}`) };
    const n = await commitImport(userId, String(f.get("batchId")), overrides, today);
    refresh();
    return `${n} lançamentos importados.`;
  });
  if (r.ok) redirect("/financas/importar?ok=1");
  return r;
}

export async function revertImportAction(f: FormData) {
  const { userId, today } = await currentUser();
  await revertImport(userId, String(f.get("id")), today).catch(() => undefined);
  refresh();
}

// ------------------------------------------------------------------ patrimônio
const scopeOf = (f: FormData) => (f.get("scope") === "BUSINESS" ? "BUSINESS" : "PERSONAL");

export async function createInvestmentAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const d = z.object({ name: z.string().trim().min(1, "Dê um nome.").max(120), type: z.enum(["FIXED_INCOME", "STOCKS", "FUNDS", "REAL_ESTATE_FUNDS", "CRYPTO", "PENSION", "OTHER"]), invested: money("Valor aplicado") })
      .parse({ name: f.get("name") ?? "", type: f.get("type"), invested: f.get("invested") ?? "" });
    const cur = parseMoney(String(f.get("current") ?? "")) || d.invested;
    const inv = await db.investment.create({ data: { userId, name: d.name, type: d.type, institution: String(f.get("institution") ?? "") || null, investedAmount: dbAmount(d.invested), currentValue: dbAmount(cur), startDate: new Date(String(f.get("startDate") || today)) } });
    await db.investmentSnapshot.create({ data: { userId, investmentId: inv.id, date: new Date(today), value: dbAmount(cur) } });
    refresh();
    return "Investimento cadastrado.";
  });
}

export async function updateInvestmentAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const v = parseMoney(String(f.get("value") ?? ""));
    if (Number.isNaN(v) || v < 0) throw new FinanceError("Valor atual inválido.");
    await updateInvestmentValue(userId, String(f.get("id")), v, today);
    refresh();
    return "Valor atualizado.";
  });
}

export async function createAssetAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const d = z.object({ name: z.string().trim().min(1, "Dê um nome.").max(120), type: z.enum(["REAL_ESTATE", "VEHICLE", "EQUIPMENT", "BUSINESS_EQUITY", "OTHER"]), value: money("Valor atual") })
      .parse({ name: f.get("name") ?? "", type: f.get("type"), value: f.get("value") ?? "" });
    await db.asset.create({ data: { userId, name: d.name, type: d.type, currentValue: dbAmount(d.value) } });
    refresh();
    return "Bem cadastrado.";
  });
}

export async function createDebtAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const d = z.object({ creditor: z.string().trim().min(1, "Informe o credor.").max(120), outstanding: money("Saldo devedor") }).parse({ creditor: f.get("creditor") ?? "", outstanding: f.get("outstanding") ?? "" });
    const original = parseMoney(String(f.get("original") ?? "")) || d.outstanding;
    const inst = parseMoney(String(f.get("installment") ?? ""));
    const rate = parseMoney(String(f.get("interest") ?? "")) || 0;
    await db.debt.create({ data: { userId, creditor: d.creditor, originalAmount: dbAmount(original), outstanding: dbAmount(d.outstanding), installmentAmount: Number.isNaN(inst) ? null : dbAmount(inst), monthlyInterest: rate.toFixed(4), installmentsLeft: Number(f.get("left")) || null, dueDay: Number(f.get("dueDay")) || null, scope: scopeOf(f) } });
    refresh();
    return "Dívida cadastrada.";
  });
}

export async function payDebtAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const left = await payDebt(userId, String(f.get("id")), parseMoney(String(f.get("amount") ?? "")), optId(f, "accountId"), today);
    refresh();
    return left <= 0 ? "Dívida quitada!" : "Pagamento registrado.";
  });
}

export async function deleteWealthItemAction(f: FormData) {
  const { userId } = await currentUser();
  const itemId = String(f.get("id")); const kind = String(f.get("kind"));
  if (kind === "investment") await db.investment.updateMany({ where: { id: itemId, userId }, data: { isActive: false } });
  if (kind === "asset") await db.asset.deleteMany({ where: { id: itemId, userId } });
  if (kind === "debt") await db.debt.updateMany({ where: { id: itemId, userId }, data: { status: "PAID_OFF" } });
  await db.$transaction((tx) => record(tx, userId, `${kind}.removed`, kind, itemId));
  refresh();
}

// ------------------------------------------------------------------ metas e planejamento
export async function createGoalAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const d = z.object({ name: z.string().trim().min(1, "Dê um nome à meta.").max(120), target: money("Valor-alvo") }).parse({ name: f.get("name") ?? "", target: f.get("target") ?? "" });
    const due = String(f.get("targetDate") ?? "");
    await db.financialGoal.create({ data: { userId, name: d.name, targetAmount: dbAmount(d.target), targetDate: due ? new Date(due) : null } });
    refresh();
    return "Meta criada.";
  });
}

export async function contributeGoalAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId, today } = await currentUser();
    const r = await contributeToGoal(userId, String(f.get("id")), parseMoney(String(f.get("amount") ?? "")), today);
    refresh();
    return r.achieved ? "Meta atingida!" : "Aporte registrado.";
  });
}

export async function saveBudgetAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const month = String(f.get("month"));
    if (!/^\d{4}-\d{2}$/.test(month)) throw new FinanceError("Mês inválido.");
    const cats = await db.category.findMany({ where: { userId, kind: "EXPENSE" }, select: { id: true } });
    let saved = 0;
    for (const c of cats) {
      const raw = String(f.get(`b-${c.id}`) ?? "").trim();
      const where = { userId_month_categoryId: { userId, month: new Date(`${month}-01`), categoryId: c.id } };
      if (!raw) { await db.budget.deleteMany({ where: { userId, month: new Date(`${month}-01`), categoryId: c.id } }); continue; }
      const v = parseMoney(raw);
      if (Number.isNaN(v) || v < 0) throw new FinanceError("Algum valor do planejamento está inválido.");
      await db.budget.upsert({ where, create: { userId, month: new Date(`${month}-01`), categoryId: c.id, amount: dbAmount(v) }, update: { amount: dbAmount(v) } });
      saved++;
    }
    refresh();
    return `Planejamento salvo (${saved} categorias).`;
  });
}

export async function copyBudgetAction(f: FormData) {
  const { userId } = await currentUser();
  const month = String(f.get("month")); const from = String(f.get("from"));
  const prev = await db.budget.findMany({ where: { userId, month: new Date(`${from}-01`) } });
  for (const b of prev) {
    await db.budget.upsert({ where: { userId_month_categoryId: { userId, month: new Date(`${month}-01`), categoryId: b.categoryId } }, create: { userId, month: new Date(`${month}-01`), categoryId: b.categoryId, amount: b.amount }, update: {} });
  }
  refresh();
}

export async function snapshotNetWorthAction() {
  const { userId, today } = await currentUser();
  await snapshotNetWorth(userId, today);
  refresh();
}
