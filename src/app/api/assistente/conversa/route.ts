import { auth } from "@/auth";
import { aiEnabled } from "@/server/ai/models";
import { speechEnabled } from "@/server/ai/models";
import { latestConversation, loadMessages, ownedConversation, withLiveActions } from "@/server/domain/assistant/conversations";

export const dynamic = "force-dynamic";

/** Carrega uma conversa do dono (ou a mais recente) para o painel lateral. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const userId = session.user.id;
  const c = new URL(req.url).searchParams.get("c");
  const conv = c ? await ownedConversation(userId, c.slice(0, 40)) : await latestConversation(userId);
  if (!conv) return Response.json({ error: "Conversa não encontrada" }, { status: 404 });
  const { messages } = await withLiveActions(userId, await loadMessages(userId, conv.id));
  return Response.json({ id: conv.id, messages, enabled: aiEnabled(), voice: speechEnabled() }, { headers: { "cache-control": "private, no-store" } });
}
