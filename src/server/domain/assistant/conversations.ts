import "server-only";
import type { UIMessage } from "ai";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { cardsFor, type ActionCard } from "./actions";

/** Conversas do Cortex: cada uma é do seu dono; mensagens guardadas no formato do AI SDK. */
export async function listConversations(userId: string, take = 30) {
  return db.conversation.findMany({ where: { userId, isArchived: false }, orderBy: { updatedAt: "desc" }, take, select: { id: true, title: true, updatedAt: true } });
}

export async function createConversation(userId: string) {
  return db.conversation.create({ data: { userId, title: null }, select: { id: true } });
}

/** A conversa mais recente (ou uma nova), para o painel lateral. */
export async function latestConversation(userId: string) {
  const c = await db.conversation.findFirst({ where: { userId, isArchived: false }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  return c ?? createConversation(userId);
}

export async function ownedConversation(userId: string, id: string) {
  return db.conversation.findFirst({ where: { id, userId, isArchived: false }, select: { id: true, title: true } });
}

export async function loadMessages(userId: string, conversationId: string, limit = 80): Promise<UIMessage[]> {
  const rows = await db.message.findMany({ where: { userId, conversationId }, orderBy: { createdAt: "asc" }, take: -limit, select: { id: true, role: true, parts: true, content: true } });
  return rows.map((r) => ({
    id: r.id, role: r.role === "USER" ? "user" : "assistant",
    parts: (Array.isArray(r.parts) ? r.parts : [{ type: "text", text: r.content }]) as UIMessage["parts"],
  }));
}

/** Ids das propostas citadas nas mensagens: o cartão sempre mostra o status atual do banco. */
export function actionIdsIn(messages: UIMessage[]): string[] {
  const ids = new Set<string>();
  for (const m of messages) for (const p of m.parts) {
    const out = (p as { output?: { actionId?: unknown } }).output;
    if (p.type.startsWith("tool-propor_") && out && typeof out.actionId === "string") ids.add(out.actionId);
  }
  return [...ids];
}

/** Troca, nas saídas das ferramentas, o status antigo pelo status real do banco (a IA vê a verdade). */
export async function withLiveActions(userId: string, messages: UIMessage[]): Promise<{ messages: UIMessage[]; cards: Record<string, ActionCard> }> {
  const map = await cardsFor(userId, actionIdsIn(messages));
  const next = messages.map((m) => ({
    ...m,
    parts: m.parts.map((p) => {
      const out = (p as { output?: { actionId?: string } }).output;
      if (!p.type.startsWith("tool-propor_") || !out?.actionId || !map.has(out.actionId)) return p;
      return { ...p, output: map.get(out.actionId) } as typeof p;
    }),
  }));
  return { messages: next, cards: Object.fromEntries(map) };
}

/** Imagens enviadas não ficam no banco (pesadas e pessoais): guardamos só a marca de que houve uma. */
function storable(parts: UIMessage["parts"]): Prisma.InputJsonValue {
  return parts.map((p) => (p.type === "file" ? { type: "text", text: `[${p.mediaType?.startsWith("image/") ? "imagem enviada" : "arquivo enviado"}${p.filename ? `: ${p.filename}` : ""}]` } : p)) as unknown as Prisma.InputJsonValue;
}

const plain = (parts: UIMessage["parts"]) => parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("\n").slice(0, 20_000);

/** Grava as mensagens novas da conversa (as que já existem não mudam). */
export async function saveMessages(userId: string, conversationId: string, messages: UIMessage[]) {
  const existing = new Set((await db.message.findMany({ where: { conversationId, userId }, select: { id: true } })).map((m) => m.id));
  const fresh = messages.filter((m) => !existing.has(m.id) && (m.role === "user" || m.role === "assistant"));
  if (!fresh.length) return;
  const base = Date.now() - fresh.length;
  await db.$transaction(async (tx) => {
    for (const [k, m] of fresh.entries()) {
      await tx.message.create({ data: { id: m.id.slice(0, 60), userId, conversationId, role: m.role === "user" ? "USER" : "ASSISTANT", content: plain(m.parts), parts: storable(m.parts), createdAt: new Date(base + k) } });
    }
    // as propostas desta resposta ficam ligadas à conversa
    const conv = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { title: true } });
    const firstUser = messages.find((m) => m.role === "user");
    await tx.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date(), ...(conv.title ? {} : { title: (plain(firstUser?.parts ?? []) || "Conversa").replace(/\s+/g, " ").slice(0, 80) }) } });
  });
}

export async function archiveConversation(userId: string, id: string) {
  const r = await db.conversation.updateMany({ where: { id, userId }, data: { isArchived: true } });
  return r.count > 0;
}
