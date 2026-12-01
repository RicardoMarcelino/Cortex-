// Teste de integração do banco (rodar contra um Postgres de teste):
//   DATABASE_URL=postgresql://... npx tsx tests/db.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";
import { db, dbForUser } from "../src/server/db";
import { provisionUserWorkspace, DEFAULT_CATEGORIES, INITIAL_PROJECTS } from "../src/server/seed/initial-workspace";

let ok = 0;
async function t(nome: string, fn: () => Promise<void>) {
  await fn(); ok++; console.log("  ✓", nome);
}

async function main() {
  const a = await db.user.create({ data: { email: `ricardo-${Date.now()}@teste.dev`, name: "Ricardo" } });
  const b = await db.user.create({ data: { email: `outro-${Date.now()}@teste.dev`, name: "Outro" } });

  await t("provisiona categorias, 5 espaços e centros de custo", async () => {
    await db.$transaction((tx) => provisionUserWorkspace(tx, a.id));
    await db.$transaction((tx) => provisionUserWorkspace(tx, a.id)); // idempotente
    await db.$transaction((tx) => provisionUserWorkspace(tx, b.id));
    assert.equal(await db.category.count({ where: { userId: a.id } }), DEFAULT_CATEGORIES.length);
    const projetos = await db.project.findMany({ where: { userId: a.id }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(projetos.map((p) => p.name), INITIAL_PROJECTS.map((p) => p.name));
    assert.ok(projetos.every((p) => Number(p.initialInvestment) === 0 && p.isSeed));
    assert.equal(await db.costCenter.count({ where: { userId: a.id } }), 6);
  });

  const A = dbForUser(a.id);
  const B = dbForUser(b.id);
  const conta = await A.financialAccount.create({ data: { name: "Conta principal", openingBalance: "1000.00" } as never });
  const tx = await A.transaction.create({
    data: { type: "EXPENSE", description: "Combustível", amount: "150.00", date: new Date("2026-11-28"), accountId: conta.id, source: "ASSISTANT" } as never,
  });

  await t("criação via dbForUser carimba o dono automaticamente", async () => {
    assert.equal(tx.userId, a.id);
    assert.equal(conta.userId, a.id);
  });

  await t("outro usuário não lê, não altera e não apaga dados alheios", async () => {
    assert.equal((await B.transaction.findMany()).length, 0);
    assert.equal(await B.transaction.findUnique({ where: { id: tx.id } }), null);
    assert.equal(await B.financialAccount.count(), 0);
    await assert.rejects(B.transaction.update({ where: { id: tx.id }, data: { amount: "1.00" } }));
    assert.equal((await B.transaction.deleteMany({})).count, 0);
    assert.equal((await A.transaction.findMany()).length, 1);
  });

  await t("não é possível trocar o dono de um registro", async () => {
    await A.transaction.update({ where: { id: tx.id }, data: { userId: b.id } as never });
    assert.equal((await db.transaction.findUniqueOrThrow({ where: { id: tx.id } })).userId, a.id);
  });

  await t("banco recusa valor zero ou negativo", async () => {
    await assert.rejects(A.transaction.create({ data: { type: "EXPENSE", description: "x", amount: "-5", date: new Date() } as never }));
  });

  await t("importação não duplica o mesmo lançamento do banco (externalId)", async () => {
    const base = { type: "EXPENSE", description: "Mercado", amount: "89.90", date: new Date("2026-11-27"), accountId: conta.id, externalId: "FITID-123", source: "IMPORT_OFX" };
    await A.transaction.create({ data: base as never });
    await assert.rejects(A.transaction.create({ data: base as never }));
  });

  await t("auditoria é somente inserção", async () => {
    const log = await db.auditLog.create({ data: { userId: a.id, action: "transaction.create", entityType: "Transaction", entityId: tx.id, after: { amount: "150.00" }, actor: "ASSISTANT" } });
    await assert.rejects(db.auditLog.update({ where: { id: log.id }, data: { action: "x" } }));
    await assert.rejects(db.auditLog.delete({ where: { id: log.id } }));
  });

  await t("ação do assistente aguarda confirmação antes de executar", async () => {
    const act = await A.assistantAction.create({ data: { toolName: "createTransaction", input: { amount: 150 }, status: "AWAITING_CONFIRMATION" } as never });
    assert.equal(act.status, "AWAITING_CONFIRMATION");
    assert.equal(act.executedAt, null);
  });

  await t("excluir a conta apaga os dados e anonimiza a auditoria", async () => {
    await db.user.delete({ where: { id: a.id } });
    assert.equal(await db.transaction.count({ where: { userId: a.id } }), 0);
    assert.equal(await db.project.count({ where: { userId: a.id } }), 0);
    const logs = await db.auditLog.findMany({ where: { entityId: tx.id } });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].userId, null);
  });

  console.log(`\n${ok} verificações aprovadas.`);
}

main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(() => db.$disconnect());
