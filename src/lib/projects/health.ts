import { diffDays } from "@/lib/tz";

export type TaskLite = { status: string; dueDate: string | null; priority?: string; completedAt?: string | null };
export type Signal = { tone: "red" | "amber" | "cyan"; code: string; text: string };

/** Progresso por tarefas concluídas (canceladas não contam). */
export function progress(tasks: TaskLite[]) {
  const live = tasks.filter((t) => t.status !== "CANCELED");
  const done = live.filter((t) => t.status === "DONE").length;
  return { total: live.length, done, pct: live.length ? Math.round((done / live.length) * 100) : 0 };
}

/**
 * Sinais de saúde do projeto, calculados só com o que está registrado:
 * prazo vencido ou apertado, tarefas atrasadas ou bloqueadas, projeto parado e orçamento.
 */
export function healthSignals(p: {
  status: string; dueDate: string | null; tasks: TaskLite[]; lastActivity: string | null; today: string;
  approvedBudget: number; spent: number;
}): { level: "ok" | "attention" | "risk" | "idle"; signals: Signal[] } {
  const signals: Signal[] = [];
  if (["COMPLETED", "ARCHIVED"].includes(p.status)) return { level: "ok", signals };
  if (p.status === "IDEA") return { level: "idle", signals };
  const open = p.tasks.filter((t) => !["DONE", "CANCELED"].includes(t.status));
  const late = open.filter((t) => t.dueDate && t.dueDate < p.today);
  const blocked = open.filter((t) => t.status === "BLOCKED");
  const pr = progress(p.tasks);

  if (p.dueDate && p.dueDate < p.today) signals.push({ tone: "red", code: "late", text: `Prazo do projeto venceu há ${diffDays(p.dueDate, p.today)} dia(s).` });
  else if (p.dueDate && diffDays(p.today, p.dueDate) <= 14 && pr.total > 0 && pr.pct < 50) signals.push({ tone: "amber", code: "tight", text: `Faltam ${diffDays(p.today, p.dueDate)} dia(s) para o prazo e só ${pr.pct}% das tarefas estão feitas.` });
  if (late.length) signals.push({ tone: "red", code: "late_tasks", text: `${late.length} tarefa(s) atrasada(s).` });
  if (blocked.length) signals.push({ tone: "amber", code: "blocked", text: `${blocked.length} tarefa(s) bloqueada(s).` });
  if (p.status === "IN_PROGRESS" && p.lastActivity && diffDays(p.lastActivity, p.today) >= 14) signals.push({ tone: "amber", code: "stalled", text: `Parado: nenhuma movimentação há ${diffDays(p.lastActivity, p.today)} dias.` });
  if (p.status === "IN_PROGRESS" && open.length === 0 && pr.total > 0) signals.push({ tone: "cyan", code: "no_next", text: "Todas as tarefas estão feitas. Defina os próximos passos ou conclua o projeto." });
  if (p.status === "IN_PROGRESS" && pr.total === 0) signals.push({ tone: "cyan", code: "no_tasks", text: "Sem tarefas ainda. Quebre o projeto em próximos passos." });
  if (p.approvedBudget > 0) {
    const use = p.spent / p.approvedBudget;
    if (use > 1) signals.push({ tone: "red", code: "over_budget", text: `Custos passaram o orçamento em ${Math.round((use - 1) * 100)}%.` });
    else if (use >= 0.8) signals.push({ tone: "amber", code: "budget_80", text: `${Math.round(use * 100)}% do orçamento já foi usado.` });
  }
  const level = signals.some((s) => s.tone === "red") ? "risk" : signals.some((s) => s.tone === "amber") ? "attention" : "ok";
  return { level, signals };
}

export const STATUS_LABEL = { IDEA: "Ideia", PLANNING: "Planejamento", IN_PROGRESS: "Em andamento", PAUSED: "Pausado", COMPLETED: "Concluído", ARCHIVED: "Arquivado" } as const;
export const TASK_LABEL = { TODO: "A fazer", IN_PROGRESS: "Fazendo", BLOCKED: "Bloqueada", DONE: "Feita", CANCELED: "Cancelada" } as const;
export const LEVEL_LABEL = { ok: "Saudável", attention: "Atenção", risk: "Em risco", idle: "Ideia" } as const;
