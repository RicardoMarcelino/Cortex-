"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth, signOut } from "@/auth";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { currentSessionToken, sessionPublicId } from "@/server/sessions";
import { TIMEZONE_IDS } from "@/lib/timezones";
import { createDemoData, clearDemoData } from "@/server/demo/demo-data";

export type FormState = { ok?: boolean; error?: string; message?: string; at?: number };

async function requireUserId() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Sessão expirada. Entre novamente.");
  return session.user.id;
}

export async function signOutAction() {
  const userId = await requireUserId();
  await audit({ userId, action: "auth.sign_out", entityType: "User", entityId: userId });
  await signOut({ redirectTo: "/entrar" });
}

const profileSchema = z.object({
  name: z.string().trim().min(2, "O nome precisa ter pelo menos 2 letras.").max(60, "Nome muito longo."),
  timezone: z.enum(TIMEZONE_IDS),
});

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = profileSchema.safeParse({ name: form.get("name"), timezone: form.get("timezone") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos.", at: Date.now() };
  const before = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, timezone: true } });
  await db.user.update({ where: { id: userId }, data: parsed.data });
  await audit({ userId, action: "user.update_profile", entityType: "User", entityId: userId, before, after: parsed.data });
  revalidatePath("/", "layout");
  return { ok: true, message: "Perfil atualizado.", at: Date.now() };
}

/** Encerra uma sessão do próprio usuário em outro aparelho (identificada pelo hash, nunca pelo token). */
export async function revokeSession(form: FormData) {
  const userId = await requireUserId();
  const publicId = String(form.get("sessionId") ?? "");
  const current = await currentSessionToken();
  const sessions = await db.session.findMany({ where: { userId }, select: { sessionToken: true } });
  const target = sessions.find((s) => sessionPublicId(s.sessionToken) === publicId);
  if (!target || target.sessionToken === current) return;
  await db.session.delete({ where: { sessionToken: target.sessionToken } });
  await audit({ userId, action: "auth.revoke_session", entityType: "Session", entityId: publicId });
  revalidatePath("/configuracoes");
}

/** "Sair de todos os outros aparelhos": mantém só a sessão atual. */
export async function revokeOtherSessions() {
  const userId = await requireUserId();
  const current = await currentSessionToken();
  const { count } = await db.session.deleteMany({ where: { userId, ...(current ? { NOT: { sessionToken: current } } : {}) } });
  await audit({ userId, action: "auth.revoke_other_sessions", entityType: "Session", after: { count } });
  revalidatePath("/configuracoes");
}


/** Carrega [DADOS DE DEMONSTRAÇÃO] (uma vez). */
export async function loadDemoAction(): Promise<FormState> {
  const userId = await requireUserId();
  const existing = await db.transaction.count({ where: { userId, isDemo: true } });
  if (existing > 0) return { ok: false, error: "Os dados de demonstração já estão carregados.", at: Date.now() };
  const { created } = await createDemoData(userId);
  revalidatePath("/", "layout");
  return { ok: true, message: `${created} registros de demonstração criados.`, at: Date.now() };
}

/** Limpa todos os [DADOS DE DEMONSTRAÇÃO] com um clique (confirmado na tela). */
export async function clearDemoAction(): Promise<FormState> {
  const userId = await requireUserId();
  const { removed } = await clearDemoData(userId);
  revalidatePath("/", "layout");
  return { ok: true, message: `${removed} registros de demonstração removidos.`, at: Date.now() };
}
