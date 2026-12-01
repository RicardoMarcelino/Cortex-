"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/(app)/actions";
import { currentUser } from "@/server/session-user";
import { db } from "@/server/db";
import { createProject, ProjectError, setProjectStatus, trashProject, updateProject, type ProjectInput } from "@/server/domain/projects/projects";
import * as I from "@/server/domain/projects/items";
import { parseMoney } from "@/lib/finance/money";

const refresh = () => revalidatePath("/", "layout");
const STATUS = ["IDEA", "PLANNING", "IN_PROGRESS", "PAUSED", "COMPLETED", "ARCHIVED"] as const;
const TSTATUS = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE", "CANCELED"] as const;
const PRIO = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).transform((v) => v || null);
const txt = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const LABELS: Record<string, string> = { approvedBudget: "Orçamento", initialInvestment: "Investimento inicial", monthlyCost: "Custo mensal previsto", expectedMonthlyRevenue: "Receita mensal esperada" };
const amount = (f: FormData, k: string) => { const v = str(f, k).trim(); if (!v) return 0; const n = parseMoney(v); if (Number.isNaN(n) || n < 0) throw new ProjectError(`${LABELS[k] ?? k}: valor inválido (ex.: 1.500 ou 1.500,00).`); return n; };

async function run(fn: () => Promise<string>): Promise<FormState> {
  try { return { ok: true, message: await fn(), at: Date.now() }; }
  catch (e) {
    if (e instanceof ProjectError) return { ok: false, error: e.message, at: Date.now() };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Dados inválidos.", at: Date.now() };
    console.error("[cortex] projetos", e);
    return { ok: false, error: "Não foi possível salvar agora. Tente novamente.", at: Date.now() };
  }
}

function projectInput(f: FormData): ProjectInput {
  const d = z.object({
    name: z.string().trim().min(1, "Dê um nome ao projeto.").max(120), description: txt(4000), objective: txt(2000), category: z.string().trim().max(60),
    status: z.enum(STATUS), scope: z.enum(["PERSONAL", "BUSINESS"]), startDate: optDate, dueDate: optDate, color: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#3b82f6"),
  }).parse({ name: str(f, "name"), description: str(f, "description"), objective: str(f, "objective"), category: str(f, "category") || "Geral", status: f.get("status") ?? "PLANNING", scope: f.get("scope") ?? "BUSINESS", startDate: str(f, "startDate"), dueDate: str(f, "dueDate"), color: str(f, "color") });
  return { ...d, approvedBudget: amount(f, "approvedBudget"), initialInvestment: amount(f, "initialInvestment"), monthlyCost: amount(f, "monthlyCost"), expectedMonthlyRevenue: amount(f, "expectedMonthlyRevenue") };
}

export async function createProjectAction(_: FormState, f: FormData): Promise<FormState> {
  let slug = "";
  const r = await run(async () => {
    const { userId } = await currentUser();
    const p = await createProject(userId, projectInput(f), f.get("phases") === "on");
    slug = p.slug; refresh();
    return "Projeto criado.";
  });
  if (r.ok) redirect(`/projetos/${slug}`);
  return r;
}

export async function updateProjectAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    await updateProject(userId, str(f, "id"), projectInput(f));
    refresh();
    return "Projeto atualizado.";
  });
}

export async function setProjectStatusAction(f: FormData) {
  const { userId } = await currentUser();
  const s = z.enum(STATUS).safeParse(f.get("status"));
  if (s.success) await setProjectStatus(userId, str(f, "id"), s.data).catch(() => undefined);
  refresh();
}

export async function trashProjectAction(f: FormData) {
  const { userId } = await currentUser();
  await trashProject(userId, str(f, "id")).catch(() => undefined);
  refresh();
  redirect("/projetos");
}

// ------------------------------------------------------------------ tarefas
function taskInput(f: FormData): I.TaskInput {
  const est = Number(str(f, "estimateHours").replace(",", "."));
  return z.object({
    title: z.string().trim().min(1, "Informe a tarefa.").max(200), description: txt(5000), priority: z.enum(PRIO), status: z.enum(TSTATUS), dueDate: optDate,
    milestoneId: z.string().cuid().nullable(), assigneeId: z.string().cuid().nullable(), estimateMinutes: z.number().int().min(0).max(100000).nullable(),
  }).parse({ title: str(f, "title"), description: str(f, "description"), priority: f.get("priority") ?? "MEDIUM", status: f.get("status") ?? "TODO", dueDate: str(f, "dueDate"),
    milestoneId: str(f, "milestoneId") || null, assigneeId: str(f, "assigneeId") || null, estimateMinutes: Number.isFinite(est) && est > 0 ? Math.round(est * 60) : null });
}

export async function createTaskAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    await I.createTask(userId, str(f, "projectId"), taskInput(f));
    refresh();
    return "Tarefa criada.";
  });
}

export async function updateTaskAction(_: FormState, f: FormData): Promise<FormState> {
  const r = await run(async () => {
    const { userId } = await currentUser();
    await I.updateTask(userId, str(f, "id"), taskInput(f));
    refresh();
    return "Tarefa salva.";
  });
  if (r.ok) redirect(`/projetos/${str(f, "slug")}?aba=tarefas`);
  return r;
}

export async function moveTaskAction(f: FormData) {
  const { userId } = await currentUser();
  const s = z.enum(TSTATUS).safeParse(f.get("status"));
  if (s.success) await I.moveTask(userId, str(f, "id"), s.data).catch(() => undefined);
  refresh();
}

export async function trashTaskAction(f: FormData) {
  const { userId } = await currentUser();
  await I.trashTask(userId, str(f, "id")).catch(() => undefined);
  refresh();
  if (f.get("back")) redirect(str(f, "back"));
}

// ------------------------------------------------------------------ fases, diário, documentos, equipe
export async function createMilestoneAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    await I.createMilestone(userId, str(f, "projectId"), { name: str(f, "name"), description: str(f, "description").trim() || null, dueDate: str(f, "dueDate") || null });
    refresh();
    return "Fase criada.";
  });
}
export async function toggleMilestoneAction(f: FormData) { const { userId } = await currentUser(); await I.toggleMilestone(userId, str(f, "id")).catch(() => undefined); refresh(); }
export async function moveMilestoneAction(f: FormData) { const { userId } = await currentUser(); await I.moveMilestone(userId, str(f, "id"), f.get("dir") === "-1" ? -1 : 1).catch(() => undefined); refresh(); }
export async function deleteMilestoneAction(f: FormData) { const { userId } = await currentUser(); await I.deleteMilestone(userId, str(f, "id")).catch(() => undefined); refresh(); }

export async function addDecisionAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const kind = str(f, "kind");
    const prefix = kind === "BUG" ? "Bug resolvido: " : kind === "LEARN" ? "Aprendizado: " : "";
    await I.addDecision(userId, str(f, "projectId"), { title: prefix + str(f, "title").trim(), rationale: str(f, "rationale").trim() || null, decidedAt: str(f, "decidedAt") || null });
    refresh();
    return "Registrado no diário.";
  });
}
export async function deleteDecisionAction(f: FormData) { const { userId } = await currentUser(); await I.deleteDecision(userId, str(f, "id")).catch(() => undefined); refresh(); }

export async function addDocumentAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => { const { userId } = await currentUser(); await I.addDocument(userId, str(f, "projectId"), { name: str(f, "name"), url: str(f, "url") }); refresh(); return "Documento adicionado."; });
}
export async function deleteDocumentAction(f: FormData) { const { userId } = await currentUser(); await I.deleteDocument(userId, str(f, "id")).catch(() => undefined); refresh(); }

export async function addMemberAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => { const { userId } = await currentUser(); await I.addMember(userId, str(f, "projectId"), { name: str(f, "name"), email: str(f, "email").trim() || null, role: str(f, "role").trim() || null }); refresh(); return "Pessoa adicionada."; });
}
export async function removeMemberAction(f: FormData) { const { userId } = await currentUser(); await I.removeMember(userId, str(f, "id")).catch(() => undefined); refresh(); }

/** Ideia vira projeto de verdade: passa para planejamento e ganha as fases MVP e Melhorias futuras, se ainda não tiver fases. */
export async function promoteIdeaAction(f: FormData) {
  const { userId } = await currentUser();
  const id = str(f, "id");
  const p = await db.project.findFirst({ where: { id, userId, deletedAt: null, status: "IDEA" }, include: { _count: { select: { milestones: true } } } });
  if (!p) return;
  await setProjectStatus(userId, id, "PLANNING");
  if (p._count.milestones === 0) { await I.createMilestone(userId, id, { name: "MVP", description: "O mínimo que precisa funcionar para lançar.", dueDate: null }); await I.createMilestone(userId, id, { name: "Melhorias futuras", description: "O que fica para depois do lançamento.", dueDate: null }); }
  refresh();
}
