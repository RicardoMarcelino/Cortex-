// Confere os números do dashboard contra um banco de TESTE.
//   DATABASE_URL=postgresql://... npx tsx --conditions=react-server tests/dashboard.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";
import { db } from "../src/server/db";
import { provisionUserWorkspace } from "../src/server/seed/initial-workspace";
import { createDemoData, clearDemoData } from "../src/server/demo/demo-data";
import { loadDashboard } from "../src/server/domain/dashboard";
import { buildAlerts } from "../src/lib/dashboard-rules";

let ok = 0;
async function t(nome: string, fn: () => Promise<void>) { await fn(); ok++; console.log("  ✓", nome); }

async function main() {
  const u = await db.user.create({ data: { email: `dash-${Date.now()}@teste.dev`, name: "Ricardo" } });
  const other = await db.user.create({ data: { email: `outro-${Date.now()}@teste.dev`, name: "Outro" } });
  await db.$transaction((tx) => provisionUserWorkspace(tx, u.id));
  await db.$transaction((tx) => provisionUserWorkspace(tx, other.id));

  await t("sem dados: tudo zerado e sem alertas", async () => {
    const d = await loadDashboard(u.id);
    assert.equal(d.balance.accounts, 0);
    assert.equal(d.month.income + d.month.expense, 0);
    assert.equal(d.due.length + d.events.length + d.tasks.length, 0);
    assert.equal(d.projects.length, 4); // "Novas Empresas e Ideias" está como Ideia, não em andamento
    assert.deepEqual(buildAlerts(d), []);
    assert.equal(d.hasDemo, false);
  });

  const { created } = await createDemoData(u.id);
  const d = await loadDashboard(u.id);

  await t("demonstração cria 37 registros marcados", async () => {
    assert.equal(created, 37);
    assert.equal(d.hasDemo, true);
  });
  await t("saldo = aberturas + movimentos pagos fora do cartão (R$ 13.609,65)", async () => {
    assert.equal(d.balance.accounts, 2);
    assert.equal(d.balance.total.toFixed(2), "13609.65");
  });
  await t("receitas R$ 8.800 (+1.500 a receber); despesas R$ 3.360,25 incluindo cartão (+129,90 a pagar)", async () => {
    assert.equal(d.month.income.toFixed(2), "8800.00");
    assert.equal(d.month.pendingIncome.toFixed(2), "1500.00");
    assert.equal(d.month.expense.toFixed(2), "3360.25");
    assert.equal(d.month.pendingExpense.toFixed(2), "129.90");
    assert.equal(d.previousMonthExpense.toFixed(2), "3300.00");
  });
  await t("contas a vencer: vencida, hoje e em 3 dias (IPVA em 12 dias fica de fora)", async () => {
    assert.deepEqual(d.due.map((x) => x.title), ["Internet fibra", "Energia elétrica", "Condomínio"]);
    assert.equal(d.due.reduce((s, x) => s + x.amount, 0).toFixed(2), "1057.30");
  });
  await t("4 compromissos, 5 tarefas abertas, NutriDiet com 1/3 tarefas", async () => {
    assert.equal(d.events.length, 4);
    assert.equal(d.tasks.length, 5);
    const nutri = d.projects.find((p) => p.slug === "nutridiet")!;
    assert.equal(`${nutri.done}/${nutri.total}`, "1/3");
  });
  await t("alertas: conta vencida, conta de hoje, tarefa atrasada", async () => {
    assert.deepEqual(buildAlerts(d).map((a) => a.title), ["1 conta vencida", "1 conta vence hoje", "1 tarefa atrasada"]);
  });
  await t("outro usuário não vê nada da demonstração", async () => {
    const o = await loadDashboard(other.id);
    assert.equal(o.balance.accounts + o.due.length + o.events.length + o.tasks.length, 0);
  });
  await t("dado real criado depois continua após limpar a demonstração", async () => {
    const real = await db.financialAccount.create({ data: { userId: u.id, name: "Conta real", openingBalance: "100.00" } });
    const { removed } = await clearDemoData(u.id);
    assert.equal(removed, 37);
    const after = await loadDashboard(u.id);
    assert.equal(after.hasDemo, false);
    assert.equal(after.balance.total.toFixed(2), "100.00");
    assert.equal(after.tasks.length, 0);
    assert.equal(after.projects.length, 4);
    assert.ok(await db.financialAccount.findUnique({ where: { id: real.id } }));
  });
  await t("criação e limpeza ficaram na auditoria", async () => {
    assert.equal(await db.auditLog.count({ where: { userId: u.id, action: { in: ["demo.create", "demo.clear"] } } }), 2);
  });
  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(() => db.$disconnect());
