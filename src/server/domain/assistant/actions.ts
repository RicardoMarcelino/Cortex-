import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { bestMatch, clean, splitLocal } from "@/lib/assistant/match";
import { suggestCategory } from "@/lib/finance/categorize";
import { money, dateBR } from "@/lib/format";
import { localToInstant } from "@/lib/agenda/time";
import { diffDays, todayIn } from "@/lib/tz";
import { TYPE_LABEL, type MemType } from "@/lib/memory/detect";
import { normalizeTag } from "@/lib/memory/tags";
import { createTransaction } from "@/server/domain/finance/transactions";
import { createEvent } from "@/server/domain/agenda/events";
import { createTask } from "@/server/domain/projects/items";
import { capture, organize } from "@/server/domain/memory/notes";

/**
 * TRAVA DE SEGURANÇA (Human-in-the-Loop):
 * a IA só PROPÕE. Cada proposta vira um registro "aguardando confirmação" e aparece como cartão.
 * A gravação acontece SOMENTE em confirmAction(), chamada pelo seu toque em "Confirmar".
 * REGRA DE VERACIDADE: o cartão só mostra "Gravado" quando o banco devolveu o id do que foi gravado.
 */
export class ActionError extends Error {}

export type ActionKind = "lancamento" | "evento" | "tarefa" | "nota" | "organizar";
export type CardLine = { label: string; value: string };
export type ActionCard = {
  actionId: string; kind: ActionKind; titulo: string; linhas: CardLine[]; avisos: string[];
  status: "aguardando" | "gravado" | "cancelado" | "falhou" | "expirado"; link?: string | null; erro?: string | null;
};

const TTL_HOURS = 24;
type Ctx = { userId: string; timezone: string; today: string; conversationId: string | null; toolCallId?: string | null };

async function store(ctx: Ctx, kind: ActionKind, input: Record<string, unknown>, card: Omit<ActionCard, "actionId" | "kind" | "status">): Promise<ActionCard> {
  const a = await db.assistantAction.create({
    data: {
      userId: ctx.userId, conversationId: ctx.conversationId, toolName: kind, toolCallId: ctx.toolCallId?.slice(0, 120) ?? null,
      input: { ...input, card } as Prisma.InputJsonValue, summary: card.titulo, requiresConfirmation: true,
      status: "AWAITING_CONFIRMATION", expiresAt: new Date(Date.now() + TTL_HOURS * 3600_000),
    },
  });
  return { actionId: a.id, kind, status: "aguardando", ...card };
}

// ---------------------------------------------------------------------------------- propostas

export async function proposeTransaction(ctx: Ctx, i: { tipo: "despesa" | "receita"; descricao: string; valor: number; data?: string | null; categoria?: string | null; conta?: string | null; cartao?: string | null; parcelas?: number | null; projeto?: string | null }) {
  const amount = Math.round(Number(i.valor) * 100) / 100;
  if (!(amount > 0) || amount > 1_000_000) throw new ActionError("Valor inválido: preciso do valor exato, maior que zero.");
  const description = clean(i.descricao, 140);
  if (!description) throw new ActionError("Falta a descrição do lançamento.");
  const date = splitLocal(i.data ?? "")?.date ?? ctx.today;
  if (Math.abs(diffDays(ctx.today, date)) > 400) throw new ActionError("Data fora do intervalo aceito (até cerca de um ano antes ou depois de hoje).");
  const type = i.tipo === "receita" ? "INCOME" : "EXPENSE";
  const installments = Math.max(1, Math.min(48, Math.round(Number(i.parcelas) || 1)));

  const [accounts, cards, categories, projects] = await Promise.all([
    db.financialAccount.findMany({ where: { userId: ctx.userId, isActive: true }, select: { id: true, name: true } }),
    db.creditCard.findMany({ where: { userId: ctx.userId, isActive: true }, select: { id: true, name: true } }),
    db.category.findMany({ where: { userId: ctx.userId, isArchived: false }, select: { id: true, name: true, kind: true } }),
    db.project.findMany({ where: { userId: ctx.userId, deletedAt: null }, select: { id: true, name: true } }),
  ]);
  const avisos: string[] = [];
  const card = type === "EXPENSE" ? bestMatch(i.cartao, cards) : null;
  if (i.cartao && !card && type === "EXPENSE") avisos.push(`Não achei o cartão "${clean(i.cartao, 40)}".`);
  let account = card ? null : bestMatch(i.conta, accounts);
  if (i.conta && !account && !card) avisos.push(`Não achei a conta "${clean(i.conta, 40)}".`);
  if (!card && !account && accounts.length === 1) account = accounts[0];
  if (!card && !account) avisos.push("Sem conta escolhida: o lançamento não mexe em nenhum saldo.");
  if (installments > 1 && type !== "EXPENSE") throw new ActionError("Só despesas podem ser parceladas.");
  const kinded = categories.filter((c) => c.kind === type);
  const category = bestMatch(i.categoria, kinded) ?? suggestCategory(description, type, kinded);
  const project = bestMatch(i.projeto, projects);
  if (i.projeto && !project) avisos.push(`Não achei o projeto "${clean(i.projeto, 40)}".`);

  const linhas: CardLine[] = [
    { label: "Tipo", value: type === "INCOME" ? "Receita" : "Despesa" },
    { label: "Descrição", value: description },
    { label: "Valor", value: installments > 1 ? `${money(amount)} em ${installments}x` : money(amount) },
    { label: "Data", value: dateBR(date, { day: "2-digit", month: "2-digit", year: "numeric" }) },
    { label: card ? "Cartão" : "Conta", value: card?.name ?? account?.name ?? "Nenhuma" },
    { label: "Categoria", value: category?.name ?? "Sem categoria" },
  ];
  if (project) linhas.push({ label: "Projeto", value: project.name });
  return store(ctx, "lancamento", {
    type, description, amount, date, installments, accountId: account?.id ?? null, creditCardId: card?.id ?? null, categoryId: category?.id ?? null, projectId: project?.id ?? null,
  }, { titulo: type === "INCOME" ? "Lançar receita?" : "Lançar despesa?", linhas, avisos });
}

export async function proposeEvent(ctx: Ctx, i: { titulo: string; inicio: string; duracaoMinutos?: number | null; diaTodo?: boolean | null; local?: string | null }) {
  const title = clean(i.titulo, 140);
  if (!title) throw new ActionError("Falta o título do evento.");
  const p = splitLocal(i.inicio);
  if (!p) throw new ActionError("Data/hora do evento inválida. Use AAAA-MM-DD e HH:MM.");
  if (diffDays(ctx.today, p.date) < -1 || diffDays(ctx.today, p.date) > 730) throw new ActionError("A data do evento precisa ser de hoje em diante (até dois anos).");
  const allDay = Boolean(i.diaTodo) || !p.time;
  const minutes = Math.max(5, Math.min(24 * 60, Math.round(Number(i.duracaoMinutos) || 60)));
  const startAt = allDay ? localToInstant(p.date, "00:00", ctx.timezone) : localToInstant(p.date, p.time!, ctx.timezone);
  const endAt = allDay ? null : new Date(startAt.getTime() + minutes * 60_000);
  const location = clean(i.local, 200) || null;
  const quando = allDay ? `${dateBR(p.date, { weekday: "short", day: "2-digit", month: "2-digit" })} · dia todo` : `${dateBR(p.date, { weekday: "short", day: "2-digit", month: "2-digit" })} · ${p.time} (${minutes} min)`;
  const linhas: CardLine[] = [{ label: "Evento", value: title }, { label: "Quando", value: quando }];
  if (location) linhas.push({ label: "Local", value: location });
  return store(ctx, "evento", { title, startAt: startAt.toISOString(), endAt: endAt?.toISOString() ?? null, allDay, location }, { titulo: "Criar evento na agenda?", linhas, avisos: [] });
}

export async function proposeTask(ctx: Ctx, i: { projeto: string; titulo: string; prazo?: string | null; prioridade?: "baixa" | "media" | "alta" | "urgente" | null }) {
  const title = clean(i.titulo, 160);
  if (!title) throw new ActionError("Falta o título da tarefa.");
  const projects = await db.project.findMany({ where: { userId: ctx.userId, deletedAt: null }, select: { id: true, name: true, slug: true } });
  const project = bestMatch(i.projeto, projects) ?? projects.find((p) => p.slug === clean(i.projeto, 80).toLowerCase()) ?? null;
  if (!project) throw new ActionError(projects.length ? `Em qual projeto? Tenho: ${projects.map((p) => p.name).join(", ")}.` : "Você ainda não tem projetos. Crie um em Projetos primeiro.");
  const due = i.prazo ? splitLocal(i.prazo)?.date ?? null : null;
  const pr = ({ baixa: "LOW", media: "MEDIUM", alta: "HIGH", urgente: "URGENT" } as const)[i.prioridade ?? "media"] ?? "MEDIUM";
  const linhas: CardLine[] = [{ label: "Projeto", value: project.name }, { label: "Tarefa", value: title }, { label: "Prazo", value: due ? dateBR(due, { day: "2-digit", month: "2-digit", year: "numeric" }) : "Sem prazo" }, { label: "Prioridade", value: ({ LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" })[pr] }];
  return store(ctx, "tarefa", { projectId: project.id, slug: project.slug, title, dueDate: due, priority: pr }, { titulo: "Criar tarefa?", linhas, avisos: [] });
}

export async function proposeNote(ctx: Ctx, i: { texto: string }) {
  const text = String(i.texto ?? "").trim().slice(0, 5000);
  if (!text) throw new ActionError("O que devo anotar?");
  return store(ctx, "nota", { text }, { titulo: "Guardar na memória?", linhas: [{ label: "Texto", value: clean(text, 300) }], avisos: [] });
}

export async function proposeOrganize(ctx: Ctx, i: { notaId: string; tipo: MemType; etiquetas: string[] }) {
  const note = await db.note.findFirst({ where: { id: i.notaId, userId: ctx.userId, deletedAt: null }, select: { id: true, title: true } });
  if (!note) throw new ActionError("Não achei esse item na sua memória.");
  if (!(i.tipo in TYPE_LABEL)) throw new ActionError("Tipo inválido.");
  const tags = [...new Set((i.etiquetas ?? []).map(normalizeTag).filter(Boolean))].slice(0, 8);
  return store(ctx, "organizar", { noteId: note.id, type: i.tipo, tags }, {
    titulo: "Organizar item da caixa de entrada?",
    linhas: [{ label: "Item", value: clean(note.title, 120) }, { label: "Tipo", value: TYPE_LABEL[i.tipo] }, { label: "Etiquetas", value: tags.length ? tags.map((t) => `#${t}`).join(" ") : "nenhuma" }],
    avisos: [],
  });
}

// ---------------------------------------------------------------------------------- execução

type Stored = { card: Omit<ActionCard, "actionId" | "kind" | "status"> } & Record<string, unknown>;

export function toCard(a: { id: string; toolName: string; status: string; input: unknown; result: unknown; error: string | null; expiresAt: Date | null }): ActionCard {
  const s = a.input as Stored;
  const r = (a.result ?? {}) as { link?: string };
  const expired = a.status === "AWAITING_CONFIRMATION" && a.expiresAt !== null && a.expiresAt < new Date();
  const status: ActionCard["status"] = expired ? "expirado" : a.status === "EXECUTED" ? "gravado" : a.status === "CANCELED" ? "cancelado" : a.status === "FAILED" ? "falhou" : "aguardando";
  return { actionId: a.id, kind: a.toolName as ActionKind, ...s.card, status, link: r.link ?? null, erro: a.error };
}

export async function cardsFor(userId: string, ids: string[]) {
  if (!ids.length) return new Map<string, ActionCard>();
  const rows = await db.assistantAction.findMany({ where: { userId, id: { in: ids } } });
  return new Map(rows.map((a) => [a.id, toCard(a)]));
}

export async function confirmAction(userId: string, id: string): Promise<ActionCard> {
  const a = await db.assistantAction.findFirst({ where: { id, userId } });
  if (!a) throw new ActionError("Ação não encontrada.");
  if (a.status === "EXECUTED") return toCard(a); // já gravado: não grava duas vezes
  if (a.status !== "AWAITING_CONFIRMATION") throw new ActionError("Esta ação não está mais aguardando confirmação.");
  if (a.expiresAt && a.expiresAt < new Date()) {
    await db.assistantAction.update({ where: { id }, data: { status: "CANCELED", error: "Expirou sem confirmação." } });
    throw new ActionError("Esta proposta expirou. Peça de novo ao Cortex.");
  }
  // trava contra duplo toque: só um pedido "pega" a ação
  const claim = await db.assistantAction.updateMany({ where: { id, userId, status: "AWAITING_CONFIRMATION", confirmedAt: null }, data: { confirmedAt: new Date() } });
  if (claim.count === 0) {
    const again = await db.assistantAction.findFirstOrThrow({ where: { id, userId } });
    return toCard(again);
  }
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const today = todayIn(user.timezone);
  const i = a.input as Record<string, unknown>;
  try {
    let result: { entityType: string; entityId: string; link: string };
    if (a.toolName === "lancamento") {
      const r = await createTransaction(userId, {
        type: i.type as "INCOME" | "EXPENSE", description: String(i.description), amount: Number(i.amount), date: String(i.date),
        status: String(i.date) > today ? "PENDING" : "PAID", categoryId: (i.categoryId as string) ?? null, accountId: (i.accountId as string) ?? null,
        transferAccountId: null, creditCardId: (i.creditCardId as string) ?? null, projectId: (i.projectId as string) ?? null,
        scope: "PERSONAL", incomeKind: null, notes: "Lançado pelo Cortex Assistant", installments: Number(i.installments) || 1,
      }, today);
      result = { entityType: "Transaction", entityId: r.ids[0], link: `/financas?mes=${String(i.date).slice(0, 7)}` };
    } else if (a.toolName === "evento") {
      const ev = await createEvent(userId, user.timezone, {
        title: String(i.title), description: null, location: (i.location as string) ?? null, startAt: new Date(String(i.startAt)), endAt: i.endAt ? new Date(String(i.endAt)) : null,
        allDay: Boolean(i.allDay), rrule: null, reminderMinutes: [30], priority: "MEDIUM", context: "PERSONAL", isImportantDate: false, projectId: null,
      });
      result = { entityType: "Event", entityId: ev.id, link: `/agenda/evento/${ev.id}` };
    } else if (a.toolName === "tarefa") {
      const t = await createTask(userId, String(i.projectId), { title: String(i.title), description: null, priority: i.priority as "MEDIUM", status: "TODO", dueDate: (i.dueDate as string) ?? null, milestoneId: null, assigneeId: null, estimateMinutes: null });
      result = { entityType: "Task", entityId: t.id, link: `/projetos/${String(i.slug)}/tarefa/${t.id}` };
    } else if (a.toolName === "nota") {
      const n = await capture(userId, String(i.text));
      result = { entityType: "Note", entityId: n.id, link: `/memoria/${n.id}` };
    } else if (a.toolName === "organizar") {
      await organize(userId, String(i.noteId), i.type as MemType, (i.tags as string[]) ?? []);
      result = { entityType: "Note", entityId: String(i.noteId), link: `/memoria/${String(i.noteId)}` };
    } else {
      throw new ActionError("Tipo de ação desconhecido.");
    }
    if (!result.entityId) throw new ActionError("O banco não devolveu o registro gravado.");
    const done = await db.assistantAction.update({ where: { id }, data: { status: "EXECUTED", executedAt: new Date(), result: result as Prisma.InputJsonValue } });
    await audit({ userId, actor: "ASSISTANT", action: "assistant.action.executed", entityType: result.entityType, entityId: result.entityId, after: { actionId: id, kind: a.toolName } });
    return toCard(done);
  } catch (e) {
    const msg = e instanceof Error && e.message ? e.message.slice(0, 300) : "Falha ao gravar.";
    const failed = await db.assistantAction.update({ where: { id }, data: { status: "FAILED", error: msg } });
    return toCard(failed);
  }
}

export async function cancelAction(userId: string, id: string): Promise<ActionCard> {
  const r = await db.assistantAction.updateMany({ where: { id, userId, status: "AWAITING_CONFIRMATION", confirmedAt: null }, data: { status: "CANCELED" } });
  const a = await db.assistantAction.findFirst({ where: { id, userId } });
  if (!a) throw new ActionError("Ação não encontrada.");
  if (r.count) await audit({ userId, actor: "USER", action: "assistant.action.canceled", entityType: "AssistantAction", entityId: id });
  return toCard(a);
}

export const proposalTtlHours = TTL_HOURS;
