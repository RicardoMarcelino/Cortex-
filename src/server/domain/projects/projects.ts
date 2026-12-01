import "server-only";
import { db } from "@/server/db";
import { record, type Tx } from "@/server/domain/finance/common";
import { slugify, uniqueSlug } from "@/lib/projects/slug";
import { healthSignals, progress } from "@/lib/projects/health";
import { dateOnly, dayOf } from "@/lib/tz";

export class ProjectError extends Error {}

export type ProjectInput = {
  name: string; description: string | null; objective: string | null; category: string;
  status: "IDEA" | "PLANNING" | "IN_PROGRESS" | "PAUSED" | "COMPLETED" | "ARCHIVED"; scope: "PERSONAL" | "BUSINESS";
  startDate: string | null; dueDate: string | null; color: string;
  approvedBudget: number; initialInvestment: number; monthlyCost: number; expectedMonthlyRevenue: number;
};

const money = (n: number) => (Number.isFinite(n) && n >= 0 ? n : 0).toFixed(2);
const dt = (d: string | null) => (d ? new Date(d) : null);

function check(i: ProjectInput) {
  if (!i.name.trim()) throw new ProjectError("Dê um nome ao projeto.");
  if (i.startDate && i.dueDate && i.dueDate < i.startDate) throw new ProjectError("O prazo precisa ser depois do início.");
}

async function freeCostCenterName(tx: Tx, userId: string, name: string, exceptProject?: string) {
  const taken = new Set((await tx.costCenter.findMany({ where: { userId, ...(exceptProject ? { NOT: { projectId: exceptProject } } : {}) }, select: { name: true } })).map((c) => c.name));
  return uniqueSlug(name.slice(0, 70), taken).replace(/-(\d+)$/, " ($1)");
}

/** Cria o projeto, o centro de custo dele e, se pedido, as fases MVP e Melhorias futuras. */
export async function createProject(userId: string, i: ProjectInput, withPhases: boolean) {
  check(i);
  return db.$transaction(async (tx) => {
    const taken = new Set((await tx.project.findMany({ where: { userId }, select: { slug: true } })).map((p) => p.slug));
    const slug = uniqueSlug(slugify(i.name), taken);
    const p = await tx.project.create({
      data: {
        userId, slug, name: i.name.trim().slice(0, 120), description: i.description, objective: i.objective, category: i.category.slice(0, 60) || "Geral",
        status: i.status, scope: i.scope, startDate: dt(i.startDate), dueDate: dt(i.dueDate), color: i.color,
        approvedBudget: money(i.approvedBudget), initialInvestment: money(i.initialInvestment), monthlyCost: money(i.monthlyCost), expectedMonthlyRevenue: money(i.expectedMonthlyRevenue),
      },
    });
    await tx.costCenter.create({ data: { userId, name: await freeCostCenterName(tx, userId, p.name), scope: p.scope, color: p.color, projectId: p.id } });
    if (withPhases) await tx.milestone.createMany({ data: [{ userId, projectId: p.id, name: "MVP", description: "O mínimo que precisa funcionar para lançar.", position: 0 }, { userId, projectId: p.id, name: "Melhorias futuras", description: "O que fica para depois do lançamento.", position: 1 }] });
    await record(tx, userId, "project.created", "Project", p.id, { name: p.name, slug, status: p.status });
    return p;
  });
}

export async function ownedProject(tx: Tx, userId: string, id: string) {
  const p = await tx.project.findFirst({ where: { id, userId, deletedAt: null } });
  if (!p) throw new ProjectError("Projeto não encontrado.");
  return p;
}

/** Atualiza os dados. O endereço (slug) não muda, para os links continuarem valendo. */
export async function updateProject(userId: string, id: string, i: ProjectInput) {
  check(i);
  return db.$transaction(async (tx) => {
    const before = await ownedProject(tx, userId, id);
    const p = await tx.project.update({
      where: { id },
      data: {
        name: i.name.trim().slice(0, 120), description: i.description, objective: i.objective, category: i.category.slice(0, 60) || "Geral", status: i.status, scope: i.scope,
        startDate: dt(i.startDate), dueDate: dt(i.dueDate), color: i.color,
        approvedBudget: money(i.approvedBudget), initialInvestment: money(i.initialInvestment), monthlyCost: money(i.monthlyCost), expectedMonthlyRevenue: money(i.expectedMonthlyRevenue),
      },
    });
    if (before.name !== p.name || before.color !== p.color || before.scope !== p.scope) {
      const cc = await tx.costCenter.findFirst({ where: { userId, projectId: id } });
      if (cc) await tx.costCenter.update({ where: { id: cc.id }, data: { name: await freeCostCenterName(tx, userId, p.name, id), color: p.color, scope: p.scope } });
    }
    await record(tx, userId, "project.updated", "Project", id, { name: p.name, status: p.status }, { name: before.name, status: before.status });
    return p;
  });
}

export async function setProjectStatus(userId: string, id: string, status: ProjectInput["status"]) {
  return db.$transaction(async (tx) => {
    const before = await ownedProject(tx, userId, id);
    await tx.project.update({ where: { id }, data: { status } });
    await record(tx, userId, "project.status", "Project", id, { status }, { status: before.status });
  });
}

/** Lixeira: o projeto some das listas, mas lançamentos e histórico continuam guardados. */
export async function trashProject(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const p = await ownedProject(tx, userId, id);
    await tx.project.update({ where: { id }, data: { deletedAt: new Date() } });
    await record(tx, userId, "project.deleted", "Project", id, { name: p.name });
  });
}

type Sums = { project_id: string; type: string; total: string };

/** Receitas e custos por projeto (competência: compra no cartão conta na data da compra; sem transferências e pagamentos de fatura). */
export async function projectTotals(userId: string, projectIds: string[]) {
  if (!projectIds.length) return new Map<string, { income: number; expense: number }>();
  const rows = await db.$queryRaw<Sums[]>`SELECT project_id, type::text AS type, SUM(amount)::text AS total FROM transactions
    WHERE user_id = ${userId} AND deleted_at IS NULL AND project_id = ANY(${projectIds}) AND type IN ('INCOME','EXPENSE') GROUP BY project_id, type`;
  const m = new Map<string, { income: number; expense: number }>();
  for (const r of rows) { const cur = m.get(r.project_id) ?? { income: 0, expense: 0 }; if (r.type === "INCOME") cur.income = Number(r.total); else cur.expense = Number(r.total); m.set(r.project_id, cur); }
  return m;
}

/** Última movimentação: edição do projeto, de tarefa, marco, diário ou lançamento ligado. */
async function lastActivity(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, Date>();
  const rows = await db.$queryRaw<{ project_id: string; at: Date }[]>`
    SELECT project_id, MAX(at) AS at FROM (
      SELECT id AS project_id, updated_at AS at FROM projects WHERE user_id = ${userId} AND id = ANY(${ids})
      UNION ALL SELECT project_id, updated_at FROM tasks WHERE user_id = ${userId} AND project_id = ANY(${ids})
      UNION ALL SELECT project_id, updated_at FROM milestones WHERE user_id = ${userId} AND project_id = ANY(${ids})
      UNION ALL SELECT project_id, decided_at FROM project_decisions WHERE user_id = ${userId} AND project_id = ANY(${ids})
      UNION ALL SELECT project_id, created_at FROM transactions WHERE user_id = ${userId} AND project_id = ANY(${ids}) AND deleted_at IS NULL
    ) x GROUP BY project_id`;
  return new Map(rows.map((r) => [r.project_id, r.at]));
}

export type ProjectCard = Awaited<ReturnType<typeof projectCards>>[number];

/** Lista com progresso, próximo marco, finanças e saúde de cada projeto. */
export async function projectCards(userId: string, timezone: string, today: string) {
  const ps = await db.project.findMany({
    where: { userId, deletedAt: null }, orderBy: [{ updatedAt: "desc" }],
    include: {
      tasks: { where: { deletedAt: null }, select: { status: true, dueDate: true, priority: true } },
      milestones: { where: { completedAt: null }, orderBy: [{ position: "asc" }, { dueDate: "asc" }], take: 1, select: { name: true, dueDate: true } },
    },
  });
  const ids = ps.map((p) => p.id);
  const [totals, activity] = await Promise.all([projectTotals(userId, ids), lastActivity(userId, ids)]);
  return ps.map((p) => {
    const tasks = p.tasks.map((t) => ({ status: t.status, dueDate: t.dueDate ? dateOnly(t.dueDate) : null }));
    const t = totals.get(p.id) ?? { income: 0, expense: 0 };
    const act = activity.get(p.id);
    const health = healthSignals({ status: p.status, dueDate: p.dueDate ? dateOnly(p.dueDate) : null, tasks, lastActivity: act ? dayOf(act, timezone) : null, today, approvedBudget: Number(p.approvedBudget), spent: t.expense });
    return {
      id: p.id, slug: p.slug, name: p.name, description: p.description, color: p.color, status: p.status, category: p.category, isDemo: p.isDemo,
      dueDate: p.dueDate ? dateOnly(p.dueDate) : null, progress: progress(tasks), openTasks: tasks.filter((x) => !["DONE", "CANCELED"].includes(x.status)).length,
      nextMilestone: p.milestones[0] ? { name: p.milestones[0].name, dueDate: p.milestones[0].dueDate ? dateOnly(p.milestones[0].dueDate) : null } : null,
      income: t.income, expense: t.expense, approvedBudget: Number(p.approvedBudget), lastActivity: act ? dayOf(act, timezone) : null, health,
    };
  });
}
