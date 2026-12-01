"use server";

import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/session-user";
import { ActionError, cancelAction, confirmAction, type ActionCard } from "@/server/domain/assistant/actions";
import { archiveConversation, createConversation } from "@/server/domain/assistant/conversations";

type Res = { ok: true; card: ActionCard } | { ok: false; error: string };

/** O toque em "Confirmar" no cartão: é AQUI, e só aqui, que a proposta da IA é gravada. */
export async function confirmAssistantAction(id: string): Promise<Res> {
  try {
    const { userId } = await currentUser();
    const card = await confirmAction(userId, String(id).slice(0, 40));
    if (card.status === "gravado") revalidatePath("/", "layout");
    return { ok: true, card };
  } catch (e) {
    return { ok: false, error: e instanceof ActionError ? e.message : "Não foi possível confirmar agora." };
  }
}

export async function cancelAssistantAction(id: string): Promise<Res> {
  try {
    const { userId } = await currentUser();
    return { ok: true, card: await cancelAction(userId, String(id).slice(0, 40)) };
  } catch (e) {
    return { ok: false, error: e instanceof ActionError ? e.message : "Não foi possível cancelar agora." };
  }
}

export async function newConversationAction(): Promise<{ id: string }> {
  const { userId } = await currentUser();
  return createConversation(userId);
}

export async function archiveConversationAction(id: string): Promise<{ ok: boolean }> {
  const { userId } = await currentUser();
  const ok = await archiveConversation(userId, String(id).slice(0, 40));
  revalidatePath("/assistente");
  return { ok };
}
