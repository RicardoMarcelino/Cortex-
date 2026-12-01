// Projetos num banco de TESTE: DATABASE_URL=... npx tsx --conditions=react-server tests/projects.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";

let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }
const TZ = "America/Sao_Paulo"; const TODAY = "2026-12-01";

async function main() {
  const { db } = await import("../src/server/db");
  const { provisionUserWorkspace } = await import("../src/server/seed/initial-workspace");
  const P = await import("../src/server/domain/projects/projects");
  const I = await import("../src/server/domain/projects/items");
  const { projectFinance } = await import("../src/server/domain/projects/finance");
  const { createTransaction } = await import("../src/server/domain/finance/transactions");
  const { agendaFeed } = await import("../src/server/domain/agenda/feed");

  const u = await db.user.create({ data: { email: `pj-${Date.now()}@teste.dev`, timezone: TZ } });
  const x = await db.user.create({ data: { email: `pjx-${Date.now()}@teste.dev`, timezone: TZ } });
  await db.$transaction((tx) => provisionUserWorkspace(tx, u.id));
  await db.$transaction((tx) => provisionUserWorkspace(tx, x.id));
  const base = { description: null, objective: null, category: "Apps", status: "IN_PROGRESS" as const, scope: "BUSINESS" as const, startDate: "2026-11-01", dueDate: "2026-12-20", color: "#22d3ee", approvedBudget: 1000, initialInvestment: 0, monthlyCost: 200, expectedMonthlyRevenue: 1500 };

  let pid = "";
  await t("criar projeto: endereço único, centro de custo e fases MVP/Melhorias", async () => {
    const p = await P.createProject(u.id, { ...base, name: "NutriDiet" }, true);
    assert.equal(p.slug, "nutridiet-2", "nutridiet já existe no espaço inicial");
    const cc = await db.costCenter.findFirstOrThrow({ where: { projectId: p.id } });
    assert.equal(cc.name, "NutriDiet (2)");
    assert.deepEqual((await db.milestone.findMany({ where: { projectId: p.id }, orderBy: { position: "asc" } })).map((m) => m.name), ["MVP", "Melhorias futuras"]);
    pid = p.id;
    await assert.rejects(P.createProject(u.id, { ...base, name: "X", startDate: "2026-12-10", dueDate: "2026-12-01" }, false), /prazo/);
  });

  let taskId = "";
  await t("tarefas: criar na fase, mover no quadro grava conclusão, reabrir limpa", async () => {
    const mvp = await db.milestone.findFirstOrThrow({ where: { projectId: pid, name: "MVP" } });
    const t1 = await I.createTask(u.id, pid, { title: "Tela de login", description: null, priority: "HIGH", status: "TODO", dueDate: "2026-11-28", milestoneId: mvp.id, assigneeId: null, estimateMinutes: 120 });
    await I.createTask(u.id, pid, { title: "Cadastro de pacientes", description: null, priority: "MEDIUM", status: "BLOCKED", dueDate: null, milestoneId: mvp.id, assigneeId: null, estimateMinutes: null });
    taskId = t1.id;
    const done = await I.moveTask(u.id, t1.id, "DONE");
    assert.ok(done.completedAt);
    const back = await I.moveTask(u.id, t1.id, "IN_PROGRESS");
    assert.equal(back.completedAt, null);
  });

  await t("fase e responsável de outro projeto ou de outro usuário são recusados", async () => {
    const otherMs = await db.milestone.create({ data: { userId: x.id, projectId: (await db.project.findFirstOrThrow({ where: { userId: x.id } })).id, name: "Alheio" } });
    await assert.rejects(I.createTask(u.id, pid, { title: "x", description: null, priority: "LOW", status: "TODO", dueDate: null, milestoneId: otherMs.id, assigneeId: null, estimateMinutes: null }), /não encontrado/);
    await assert.rejects(I.moveTask(x.id, taskId, "DONE"), /não encontrada/);
    await assert.rejects(P.updateProject(x.id, pid, { ...base, name: "hack" }), /não encontrado/);
    await assert.rejects(I.addDocument(x.id, pid, { name: "a", url: "https://a.com" }), /não encontrado/);
  });

  await t("finanças do projeto: custos e receitas ligados, planejado x realizado, conta em aberto", async () => {
    const acc = await db.financialAccount.create({ data: { userId: u.id, name: "PJ", openingBalance: "0", openingDate: new Date("2026-01-01") } });
    const tool = await db.category.findFirstOrThrow({ where: { userId: u.id, kind: "EXPENSE" } });
    for (const [d, a, type] of [["2026-09-10", 300, "EXPENSE"], ["2026-10-10", 450, "EXPENSE"], ["2026-11-10", 500, "EXPENSE"], ["2026-11-20", 2000, "INCOME"]] as const)
      await createTransaction(u.id, { type, description: `mov ${d}`, amount: a, date: d, status: "PAID", categoryId: type === "EXPENSE" ? tool.id : null, accountId: acc.id, transferAccountId: null, creditCardId: null, projectId: pid, scope: "PERSONAL", incomeKind: type === "INCOME" ? "SALE" : null, notes: null, installments: 1 }, TODAY);
    await db.bill.create({ data: { userId: u.id, description: "Servidor", amount: "90.00", dueDate: new Date("2026-12-05"), projectId: pid } });
    const f = await projectFinance(u.id, pid, TODAY);
    assert.equal(f.expense, 1250); assert.equal(f.income, 2000); assert.equal(f.result, 750);
    assert.equal(f.actualAvg.monthlyCost.toFixed(2), "416.67");
    assert.equal(f.series.at(-2)!.income, 2000);
    assert.equal(f.bills[0].description, "Servidor");
    const tx = await db.transaction.findFirstOrThrow({ where: { projectId: pid } });
    assert.equal(tx.scope, "BUSINESS", "lançamento ligado a projeto vira empresarial");
  });

  await t("lista de projetos com saúde: atraso, bloqueio e orçamento estourado", async () => {
    const cards = await P.projectCards(u.id, TZ, TODAY);
    const c = cards.find((p) => p.id === pid)!;
    assert.equal(c.progress.total, 2); assert.equal(c.health.level, "risk");
    for (const code of ["late_tasks", "blocked", "over_budget"]) assert.ok(c.health.signals.some((s) => s.code === code), code);
    assert.ok(c.health.signals.some((s) => s.code === "over_budget"));
    assert.equal(c.nextMilestone?.name, "MVP");
    assert.ok(!cards.some((p) => p.name === "Alheio"));
  });

  await t("diário, documentos (só http/https) e equipe", async () => {
    await I.addDecision(u.id, pid, { title: "Usar Next.js + Postgres", rationale: "Mesmo stack do Cortex.", decidedAt: "2026-11-15" });
    await assert.rejects(I.addDocument(u.id, pid, { name: "x", url: "javascript:alert(1)" }), /Só links http|inválido/);
    const d = await I.addDocument(u.id, pid, { name: "Figma", url: "https://figma.com/file/abc" });
    assert.equal(d.url, "https://figma.com/file/abc");
    const m = await I.addMember(u.id, pid, { name: "Ana", email: "ana@x.com", role: "Design" });
    await I.updateTask(u.id, taskId, { title: "Tela de login", description: null, priority: "HIGH", status: "IN_PROGRESS", dueDate: "2026-11-28", milestoneId: null, assigneeId: m.id, estimateMinutes: 120 });
    await I.removeMember(u.id, m.id);
    assert.equal((await db.task.findUniqueOrThrow({ where: { id: taskId } })).assigneeId, null);
  });

  await t("marcos: reordenar, concluir e excluir mantém as tarefas no projeto", async () => {
    const [mvp, fut] = await db.milestone.findMany({ where: { projectId: pid }, orderBy: { position: "asc" } });
    await I.moveMilestone(u.id, fut.id, -1);
    assert.deepEqual((await db.milestone.findMany({ where: { projectId: pid }, orderBy: { position: "asc" } })).map((m) => m.name), ["Melhorias futuras", "MVP"]);
    await I.toggleMilestone(u.id, mvp.id);
    assert.ok((await db.milestone.findUniqueOrThrow({ where: { id: mvp.id } })).completedAt);
    const before = await db.task.count({ where: { projectId: pid, deletedAt: null } });
    await I.deleteMilestone(u.id, mvp.id);
    assert.equal(await db.task.count({ where: { projectId: pid, deletedAt: null } }), before);
  });

  await t("projeto parado há 14+ dias é sinalizado", async () => {
    const p = await P.createProject(u.id, { ...base, name: "Parado", dueDate: null, approvedBudget: 0 }, false);
    await I.createTask(u.id, p.id, { title: "algo", description: null, priority: "LOW", status: "TODO", dueDate: null, milestoneId: null, assigneeId: null, estimateMinutes: null });
    const old = new Date("2026-11-01T12:00:00Z");
    await db.$executeRaw`UPDATE projects SET updated_at = ${old} WHERE id = ${p.id}`;
    await db.$executeRaw`UPDATE tasks SET updated_at = ${old} WHERE project_id = ${p.id}`;
    const c = (await P.projectCards(u.id, TZ, TODAY)).find((q) => q.id === p.id)!;
    assert.ok(c.health.signals.some((s) => s.code === "stalled"), JSON.stringify(c.health));
  });

  await t("lixeira: projeto some da lista e da agenda; lançamentos continuam", async () => {
    await P.trashProject(u.id, pid);
    assert.ok(!(await P.projectCards(u.id, TZ, TODAY)).some((p) => p.id === pid));
    const feed = await agendaFeed(u.id, TZ, "2026-11-25", "2026-12-25", TODAY);
    assert.ok(!feed.some((f) => f.kind === "project" && f.title.includes("NutriDiet")));
    assert.ok(!feed.some((f) => f.kind === "task" && f.title === "Tela de login"), "tarefa de projeto na lixeira não aparece");
    assert.equal(await db.transaction.count({ where: { projectId: pid, deletedAt: null } }), 4);
    assert.ok(await db.auditLog.count({ where: { userId: u.id, entityType: "Project" } }) >= 3);
  });

  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(async () => { const { db } = await import("../src/server/db"); await db.$disconnect(); });
