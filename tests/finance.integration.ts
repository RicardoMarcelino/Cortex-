// Fluxos financeiros contra um banco de TESTE:
//   DATABASE_URL=... npx tsx --conditions=react-server tests/finance.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";
import { db } from "../src/server/db";
import { provisionUserWorkspace } from "../src/server/seed/initial-workspace";
import { createTransaction, trashTransaction, updateTransaction, type TxInput } from "../src/server/domain/finance/transactions";
import { payInvoice } from "../src/server/domain/finance/invoices";
import { createBill, payBill } from "../src/server/domain/finance/bills";
import { accountBalances } from "../src/server/domain/finance/accounts";
import { commitImport, previewImport, revertImport } from "../src/server/domain/finance/importer";
import { contributeToGoal, netWorth, payDebt } from "../src/server/domain/finance/wealth";
import { radar } from "../src/server/domain/finance/radar";
import { availableBalance, monthTotals } from "../src/server/domain/finance-summary";

let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }
const TODAY = "2026-11-30";
const base = (o: Partial<TxInput>): TxInput => ({ type: "EXPENSE", description: "x", amount: 10, date: TODAY, status: "PAID", categoryId: null, accountId: null, transferAccountId: null, creditCardId: null, projectId: null, scope: "PERSONAL", incomeKind: null, notes: null, installments: 1, ...o });

async function main() {
  const u = await db.user.create({ data: { email: `fin-${Date.now()}@teste.dev` } });
  const intruder = await db.user.create({ data: { email: `x-${Date.now()}@teste.dev` } });
  await db.$transaction((tx) => provisionUserWorkspace(tx, u.id));
  const acc = await db.financialAccount.create({ data: { userId: u.id, name: "Conta", openingBalance: "5000.00", openingDate: new Date("2026-08-01") } });
  const acc2 = await db.financialAccount.create({ data: { userId: u.id, name: "Poupança", openingBalance: "0", openingDate: new Date("2026-08-01") } });
  const card = await db.creditCard.create({ data: { userId: u.id, name: "Cartão", closingDay: 5, dueDay: 12, limitAmount: "8000" } });
  const otherAcc = await db.financialAccount.create({ data: { userId: intruder.id, name: "Alheia" } });
  const cat = async (n: string) => (await db.category.findFirstOrThrow({ where: { userId: u.id, name: n } })).id;

  await t("não usa conta de outro usuário", async () => {
    await assert.rejects(createTransaction(u.id, base({ accountId: otherAcc.id }), TODAY), /Conta não encontrad/);
  });

  await t("compra de R$ 1.000 em 3x no cartão cai em 3 faturas (Dez, Jan, Fev)", async () => {
    await createTransaction(u.id, base({ description: "Notebook", amount: 1000, date: "2026-11-30", creditCardId: card.id, installments: 3, categoryId: await cat("Outras despesas") }), TODAY);
    const inv = await db.cardInvoice.findMany({ where: { userId: u.id }, orderBy: { referenceMonth: "asc" } });
    assert.deepEqual(inv.map((i) => [i.referenceMonth.toISOString().slice(0, 7), i.totalAmount.toString(), i.dueDate.toISOString().slice(0, 10)]),
      [["2026-12", "333.34", "2026-12-12"], ["2027-01", "333.33", "2027-01-12"], ["2027-02", "333.33", "2027-02-12"]]);
  });

  await t("compra no cartão conta como despesa do mês mas não mexe no saldo", async () => {
    const m = await monthTotals(u.id, TODAY);
    assert.equal(m.expense.toFixed(2), "333.34");
    assert.equal((await availableBalance(u.id)).total.toFixed(2), "5000.00");
  });

  await t("pagar a fatura tira do saldo, quita as compras e não duplica a despesa", async () => {
    const inv = await db.cardInvoice.findFirstOrThrow({ where: { userId: u.id, referenceMonth: new Date("2026-12-01") } });
    await assert.rejects(db.$transaction((tx) => payInvoice(tx, u.id, inv.id, acc.id, 999, TODAY, TODAY)), /O valor deve ser/);
    await db.$transaction((tx) => payInvoice(tx, u.id, inv.id, acc.id, 333.34, TODAY, TODAY));
    const after = await db.cardInvoice.findUniqueOrThrow({ where: { id: inv.id } });
    assert.equal(after.status, "PAID");
    assert.equal((await availableBalance(u.id)).total.toFixed(2), "4666.66");
    assert.equal((await monthTotals(u.id, TODAY)).expense.toFixed(2), "333.34");
    assert.equal(await db.transaction.count({ where: { invoiceId: inv.id, status: "PAID" } }), 1);
  });

  await t("transferência move entre contas sem mudar o total", async () => {
    await createTransaction(u.id, base({ type: "TRANSFER", description: "Reserva", amount: 1000, accountId: acc.id, transferAccountId: acc2.id }), TODAY);
    const b = await accountBalances(u.id);
    assert.deepEqual(b.filter((x) => x.name !== "Alheia").map((x) => [x.name, x.balance.toFixed(2)]), [["Conta", "3666.66"], ["Poupança", "1000.00"]]);
    assert.equal((await availableBalance(u.id)).total.toFixed(2), "4666.66");
  });

  await t("conta mensal: pagar cria a despesa e a conta do próximo mês", async () => {
    const id = await createBill(u.id, { description: "Aluguel", amount: 2100, dueDate: "2026-11-30", categoryId: await cat("Moradia"), accountId: acc.id, projectId: null, repeatMonthly: true, reminderDaysBefore: 2 });
    const r = await payBill(u.id, id, null, TODAY);
    const next = await db.bill.findUniqueOrThrow({ where: { id: r.nextBillId! } });
    assert.equal(next.dueDate.toISOString().slice(0, 10), "2026-12-30");
    assert.equal(next.status, "PENDING");
    await assert.rejects(payBill(u.id, id, null, TODAY), /já está paga/);
    assert.equal((await availableBalance(u.id)).total.toFixed(2), "2566.66");
  });

  await t("editar e mandar parcelas para a lixeira recalcula as faturas", async () => {
    const notebook = await db.transaction.findFirstOrThrow({ where: { userId: u.id, description: "Notebook (2/3)" } });
    await updateTransaction(u.id, notebook.id, { ...base({ description: "Notebook (2/3)", amount: 400, date: "2026-12-30", creditCardId: card.id }), }, TODAY);
    assert.equal((await db.cardInvoice.findFirstOrThrow({ where: { userId: u.id, referenceMonth: new Date("2027-01-01") } })).totalAmount.toString(), "400");
    const removed = await trashTransaction(u.id, notebook.id, true, TODAY);
    assert.equal(removed, 3);
    assert.equal((await db.cardInvoice.findFirstOrThrow({ where: { userId: u.id, referenceMonth: new Date("2027-02-01") } })).totalAmount.toString(), "0");
  });

  const csv = new TextEncoder().encode("Data,Valor,Identificador,Descrição\n10/11/2026,-55.90,a1,NETFLIX.COM\n12/11/2026,-198.40,a2,POSTO SHELL\n15/11/2026,2300.00,a3,Comissão BYD\n15/11/2026,-8.00,a4,Café\n15/11/2026,-8.00,a5,Café");
  let batchId = "";
  await t("importar CSV: prévia com categorias sugeridas, duas compras iguais no mesmo dia viram 2 linhas", async () => {
    const p = await previewImport(u.id, { accountId: acc.id, creditCardId: null }, "nubank.csv", csv);
    batchId = p.batchId;
    assert.equal(p.rows.length, 5);
    const shell = p.rows.find((r) => r.description === "POSTO SHELL")!;
    assert.equal(shell.categoryId, await cat("Combustível"));
    assert.equal(p.rows.find((r) => r.description === "Comissão BYD")!.type, "INCOME");
    assert.equal(new Set(p.rows.map((r) => r.externalId)).size, 5);
  });
  await t("confirmar importa 5; o mesmo arquivo de novo é recusado", async () => {
    assert.equal(await commitImport(u.id, batchId, {}, TODAY), 5);
    await assert.rejects(previewImport(u.id, { accountId: acc.id, creditCardId: null }, "nubank.csv", csv), /já foi importado/);
  });
  await t("arquivo diferente com linhas já importadas marca as repetidas", async () => {
    const csv2 = new TextEncoder().encode("Data,Valor,Identificador,Descrição\n10/11/2026,-55.90,a1,NETFLIX.COM\n20/11/2026,-30.00,b1,Uber\n");
    const p = await previewImport(u.id, { accountId: acc.id, creditCardId: null }, "nubank2.csv", csv2);
    assert.deepEqual(p.rows.map((r) => r.duplicate), [true, false]);
    assert.equal(await commitImport(u.id, p.batchId, {}, TODAY), 1);
  });
  await t("desfazer a importação remove só os lançamentos dela", async () => {
    assert.equal(await revertImport(u.id, batchId, TODAY), 5);
    assert.equal(await db.transaction.count({ where: { userId: u.id, description: "Uber" } }), 1);
  });

  await t("dívida, investimento e meta compõem o patrimônio", async () => {
    await db.investment.create({ data: { userId: u.id, name: "CDB", investedAmount: "10000", currentValue: "10500", startDate: new Date("2026-01-01") } });
    const d = await db.debt.create({ data: { userId: u.id, creditor: "Financiamento", originalAmount: "20000", outstanding: "12000" } });
    await payDebt(u.id, d.id, 1000, acc.id, TODAY);
    const nw = await netWorth(u.id);
    assert.equal(nw.debts.toFixed(2), "11000.00");
    assert.equal(nw.investments.toFixed(2), "10500.00");
    assert.equal(nw.netWorth.toFixed(2), (nw.cash + 10500 - 11000).toFixed(2));
    const g = await db.financialGoal.create({ data: { userId: u.id, name: "Reserva", targetAmount: "1000" } });
    assert.equal((await contributeToGoal(u.id, g.id, 1000, TODAY)).achieved, true);
    assert.equal(await db.notification.count({ where: { userId: u.id, type: "GOAL_REACHED" } }), 1);
  });

  await t("Radar: recorrentes e projeção usam só dados reais", async () => {
    for (const [d, v] of [["2026-08-10", 55.9], ["2026-09-10", 55.9], ["2026-10-10", 55.9]] as const) {
      await createTransaction(u.id, base({ description: "NETFLIX.COM", amount: v, date: d, accountId: acc.id, categoryId: await cat("Assinaturas") }), TODAY);
    }
    const r = await radar(u.id, "2026-11", 3);
    assert.ok(r.recurring.some((x) => x.key === "netflix" && x.months >= 3));
    assert.equal(r.projection.length, 3);
    assert.ok(r.projection[0].committedExpense >= 2100, "aluguel de dezembro entra como compromisso");
    assert.equal(r.months.length, 6);
    const other = await radar(intruder.id, "2026-11", 3);
    assert.equal(other.hasData, false);
  });

  await t("tudo ficou na auditoria e na fila de eventos", async () => {
    assert.ok(await db.auditLog.count({ where: { userId: u.id, action: { startsWith: "transaction." } } }) >= 3);
    assert.ok(await db.domainEvent.count({ where: { userId: u.id, type: "invoice.paid" } }) === 1);
  });
  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(() => db.$disconnect());
