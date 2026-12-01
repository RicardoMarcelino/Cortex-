import { auth } from "@/auth";
import { deliverPending, scanIfStale, unreadCount } from "@/server/domain/notifications/notifications";

export const dynamic = "force-dynamic";

/** O sino consulta aqui: varre (no máximo a cada 5 min), envia o que já chegou na hora e conta os não lidos. */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const userId = session.user.id;
  try { await scanIfStale(userId); await deliverPending(new Date(), undefined, userId); } catch (e) { console.error("[cortex] avisos", e); }
  return Response.json({ unread: await unreadCount(userId) }, { headers: { "cache-control": "private, no-store" } });
}
