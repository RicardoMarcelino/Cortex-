import "server-only";
import { db } from "@/server/db";
import { record, type Tx } from "@/server/domain/finance/common";
import { ownedProject, ProjectError } from "./projects";

const dt = (d: string | null) => (d ? new Date(d) : null);

export type TaskInput = {
  title: string; description: string | null; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELED"; dueDate: string | null;
  milestoneId: string | null; assigneeId: string | null; estimateMinutes: number | null;
};

/** Marco e responsável precisam ser deste mesmo projeto. */
async function checkRefs(tx: Tx, userId: string, projectId: string, i: Pick<TaskInput, "milestoneId" | "assigneeId">) {
  if (i.milestoneId && !(await tx.milestone.findFirst({ where: { id: i.milestoneId, userId, projectId } }))) throw new ProjectError("Fase/marco não encontrado neste projeto.");
  if (i.assigneeId && !(await tx.projectMember.findFirst({ where: { id: i.assigneeId, userId, projectId } }))) throw new ProjectError("Responsável não encontrado neste projeto.");
}

export async function createTask(userId: string, projectId: string, i: TaskInput) {
  if (!i.title.trim()) throw new ProjectError("Informe a tarefa.");
  return db.$transaction(async (tx) => {
    await ownedProject(tx, userId, projectId);
    await checkRefs(tx, userId, projectId, i);
    const last = await tx.task.aggregate({ where: { projectId, status: i.status }, _max: { position: true } });
    const t = await tx.task.create({ data: { userId, projectId, title: i.title.trim().slice(0, 200), description: i.description, priority: i.priority, status: i.status, dueDate: dt(i.dueDate), milestoneId: i.milestoneId, assigneeId: i.assigneeId, estimateMinutes: i.estimateMinutes, position: (last._max.position ?? 0) + 1, completedAt: i.status === "DONE" ? new Date() : null } });
    await record(tx, userId, "task.created", "Task", t.id, { title: t.title, projectId });
    return t;
  });
}

async function ownedTask(tx: Tx, userId: string, id: string) {
  const t = await tx.task.findFirst({ where: { id, userId, deletedAt: null } });
  if (!t) throw new ProjectError("Tarefa não encontrada.");
  return t;
}

export async function updateTask(userId: string, id: string, i: TaskInput) {
  if (!i.title.trim()) throw new ProjectError("Informe a tarefa.");
  return db.$transaction(async (tx) => {
    const before = await ownedTask(tx, userId, id);
    if (before.projectId) await checkRefs(tx, userId, before.projectId, i);
    const t = await tx.task.update({ where: { id }, data: { title: i.title.trim().slice(0, 200), description: i.description, priority: i.priority, status: i.status, dueDate: dt(i.dueDate), milestoneId: i.milestoneId, assigneeId: i.assigneeId, estimateMinutes: i.estimateMinutes, completedAt: i.status === "DONE" ? before.completedAt ?? new Date() : null } });
    await record(tx, userId, "task.updated", "Task", id, { title: t.title, status: t.status }, { title: before.title, status: before.status });
    return t;
  });
}

/** Muda a coluna da tarefa no quadro. Concluir grava a data; reabrir apaga. */
export async function moveTask(userId: string, id: string, status: TaskInput["status"]) {
  return db.$transaction(async (tx) => {
    const t = await ownedTask(tx, userId, id);
    if (t.status === status) return t;
    const last = t.projectId ? await tx.task.aggregate({ where: { projectId: t.projectId, status }, _max: { position: true } }) : { _max: { position: 0 } };
    const up = await tx.task.update({ where: { id }, data: { status, position: (last._max.position ?? 0) + 1, completedAt: status === "DONE" ? new Date() : null } });
    await record(tx, userId, "task.moved", "Task", id, { status }, { status: t.status });
    return up;
  });
}

export async function trashTask(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const t = await ownedTask(tx, userId, id);
    await tx.task.update({ where: { id }, data: { deletedAt: new Date() } });
    await record(tx, userId, "task.deleted", "Task", id, { title: t.title });
  });
}

// ------------------------------------------------------------- fases / marcos
export async function createMilestone(userId: string, projectId: string, i: { name: string; description: string | null; dueDate: string | null }) {
  if (!i.name.trim()) throw new ProjectError("Dê um nome à fase ou marco.");
  return db.$transaction(async (tx) => {
    await ownedProject(tx, userId, projectId);
    const last = await tx.milestone.aggregate({ where: { projectId }, _max: { position: true } });
    const m = await tx.milestone.create({ data: { userId, projectId, name: i.name.trim().slice(0, 160), description: i.description, dueDate: dt(i.dueDate), position: (last._max.position ?? -1) + 1 } });
    await record(tx, userId, "milestone.created", "Milestone", m.id, { name: m.name, projectId });
    return m;
  });
}

export async function toggleMilestone(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const m = await tx.milestone.findFirst({ where: { id, userId } });
    if (!m) throw new ProjectError("Marco não encontrado.");
    await tx.milestone.update({ where: { id }, data: { completedAt: m.completedAt ? null : new Date() } });
    await record(tx, userId, m.completedAt ? "milestone.reopened" : "milestone.completed", "Milestone", id, { name: m.name });
  });
}

export async function moveMilestone(userId: string, id: string, dir: -1 | 1) {
  return db.$transaction(async (tx) => {
    const m = await tx.milestone.findFirst({ where: { id, userId } });
    if (!m) throw new ProjectError("Marco não encontrado.");
    const list = await tx.milestone.findMany({ where: { projectId: m.projectId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
    const k = list.findIndex((x) => x.id === id); const j = k + dir;
    if (j < 0 || j >= list.length) return;
    [list[k], list[j]] = [list[j], list[k]];
    for (const [pos, x] of list.entries()) if (x.position !== pos) await tx.milestone.update({ where: { id: x.id }, data: { position: pos } });
  });
}

/** Exclusão definitiva do marco (confirmada na tela). As tarefas dele ficam no projeto, sem fase. */
export async function deleteMilestone(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const m = await tx.milestone.findFirst({ where: { id, userId } });
    if (!m) throw new ProjectError("Marco não encontrado.");
    await tx.task.updateMany({ where: { milestoneId: id, userId }, data: { milestoneId: null } });
    await tx.milestone.delete({ where: { id } });
    await record(tx, userId, "milestone.deleted", "Milestone", id, { name: m.name, projectId: m.projectId });
  });
}

// ------------------------------------------------------------- diário, documentos, equipe
export async function addDecision(userId: string, projectId: string, i: { title: string; rationale: string | null; decidedAt: string | null }) {
  if (!i.title.trim()) throw new ProjectError("Escreva o que foi decidido ou aprendido.");
  return db.$transaction(async (tx) => {
    await ownedProject(tx, userId, projectId);
    const d = await tx.projectDecision.create({ data: { userId, projectId, title: i.title.trim().slice(0, 200), rationale: i.rationale, decidedAt: i.decidedAt ? new Date(`${i.decidedAt}T12:00:00Z`) : new Date() } });
    await record(tx, userId, "decision.created", "ProjectDecision", d.id, { title: d.title, projectId });
    return d;
  });
}

export async function deleteDecision(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const d = await tx.projectDecision.findFirst({ where: { id, userId } });
    if (!d) throw new ProjectError("Registro não encontrado.");
    await tx.projectDecision.delete({ where: { id } });
    await record(tx, userId, "decision.deleted", "ProjectDecision", id, { title: d.title, rationale: d.rationale, projectId: d.projectId });
  });
}

export function safeUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new ProjectError("Endereço inválido. Cole o link completo, começando com https://"); }
  if (!["https:", "http:"].includes(u.protocol)) throw new ProjectError("Só links http ou https.");
  return u.toString();
}

export async function addDocument(userId: string, projectId: string, i: { name: string; url: string }) {
  if (!i.name.trim()) throw new ProjectError("Dê um nome ao documento.");
  const url = safeUrl(i.url);
  return db.$transaction(async (tx) => {
    await ownedProject(tx, userId, projectId);
    const d = await tx.projectDocument.create({ data: { userId, projectId, name: i.name.trim().slice(0, 200), url } });
    await record(tx, userId, "document.created", "ProjectDocument", d.id, { name: d.name, projectId });
    return d;
  });
}

export async function deleteDocument(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const d = await tx.projectDocument.findFirst({ where: { id, userId } });
    if (!d) throw new ProjectError("Documento não encontrado.");
    await tx.projectDocument.delete({ where: { id } });
    await record(tx, userId, "document.deleted", "ProjectDocument", id, { name: d.name, url: d.url, projectId: d.projectId });
  });
}

export async function addMember(userId: string, projectId: string, i: { name: string; email: string | null; role: string | null }) {
  if (!i.name.trim()) throw new ProjectError("Informe o nome.");
  if (i.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.email)) throw new ProjectError("E-mail inválido.");
  return db.$transaction(async (tx) => {
    await ownedProject(tx, userId, projectId);
    const m = await tx.projectMember.create({ data: { userId, projectId, name: i.name.trim().slice(0, 120), email: i.email, role: i.role?.slice(0, 80) ?? null } });
    await record(tx, userId, "member.created", "ProjectMember", m.id, { name: m.name, projectId });
    return m;
  });
}

export async function removeMember(userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const m = await tx.projectMember.findFirst({ where: { id, userId } });
    if (!m) throw new ProjectError("Pessoa não encontrada.");
    await tx.task.updateMany({ where: { assigneeId: id, userId }, data: { assigneeId: null } });
    await tx.projectMember.delete({ where: { id } });
    await record(tx, userId, "member.removed", "ProjectMember", id, { name: m.name, projectId: m.projectId });
  });
}
