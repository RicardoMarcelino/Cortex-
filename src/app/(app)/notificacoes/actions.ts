"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { deliverPending, markAllRead, markRead, NotificationError, savePrefs, saveSchedule, type Pref } from "@/server/domain/notifications/notifications";
import { NOTIFICATION_TYPES, type NotificationTypeName } from "@/lib/notifications/meta";
import { pushConfigured } from "@/server/domain/notifications/push";
import type { FormState } from "@/app/(app)/actions";

export async function markReadAction(id: string) {
  const { userId } = await currentUser();
  await markRead(userId, String(id).slice(0, 40));
  revalidatePath("/notificacoes");
}

export async function markAllReadAction(): Promise<FormState> {
  const { userId } = await currentUser();
  const n = await markAllRead(userId);
  revalidatePath("/notificacoes");
  return { ok: true, message: n ? `${n} aviso(s) marcados como lidos.` : "Nada para marcar.", at: Date.now() };
}

export async function savePrefsAction(_: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await currentUser();
  const prefs: Partial<Record<NotificationTypeName, Pref>> = {};
  for (const t of NOTIFICATION_TYPES) prefs[t] = { on: fd.get(`on_${t}`) === "on", push: fd.get(`push_${t}`) === "on" };
  try {
    await savePrefs(userId, prefs);
    await saveSchedule(userId, { briefingTime: String(fd.get("briefingTime") ?? "07:00"), quietStart: String(fd.get("quietStart") ?? "") || null, quietEnd: String(fd.get("quietEnd") ?? "") || null });
  } catch (e) {
    return { ok: false, error: e instanceof NotificationError ? e.message : "Não foi possível salvar.", at: Date.now() };
  }
  revalidatePath("/notificacoes");
  return { ok: true, message: "Preferências salvas.", at: Date.now() };
}

/** Teste de verdade: cria um aviso e tenta entregar agora. Só diz "enviado" se algum aparelho aceitou. */
export async function sendTestAction(): Promise<FormState> {
  const { userId } = await currentUser();
  if (!pushConfigured()) return { ok: false, error: "Avisos no celular estão desligados no servidor (faltam as chaves VAPID).", at: Date.now() };
  const devices = await db.pushSubscription.count({ where: { userId } });
  if (!devices) return { ok: false, error: "Nenhum aparelho inscrito. Toque em Ativar neste celular primeiro.", at: Date.now() };
  const n = await db.notification.create({ data: { userId, type: "SYSTEM", channel: "PUSH", title: "Teste do Cortex", body: "Se você está lendo isto no celular, os avisos estão funcionando.", link: "/notificacoes", dedupeKey: `test:${Date.now()}` } });
  await deliverPending(new Date(), undefined, userId);
  const after = await db.notification.findUniqueOrThrow({ where: { id: n.id } });
  revalidatePath("/notificacoes");
  return after.sentAt ? { ok: true, message: `Aviso de teste enviado para ${devices} aparelho(s).`, at: Date.now() } : { ok: false, error: after.error ?? "O envio falhou.", at: Date.now() };
}
