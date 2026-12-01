import "server-only";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { todayIn } from "@/lib/tz";

/** Usuário logado + "hoje" no fuso dele. Lança erro se a sessão expirou. */
export async function currentUser() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Sessão expirada. Entre novamente.");
  const u = await db.user.findUniqueOrThrow({ where: { id: session.user.id }, select: { id: true, timezone: true } });
  return { userId: u.id, timezone: u.timezone, today: todayIn(u.timezone) };
}
