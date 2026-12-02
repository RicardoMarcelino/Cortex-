import Link from "next/link";
import { redirect } from "next/navigation";
import { X } from "lucide-react";
import { auth } from "@/auth";
import { CortexAvatar, CortexStatus } from "@/components/assistant/avatar";
import { NeuralStage } from "@/components/assistant/neural-field";
import { AssistantChat } from "@/components/assistant/chat";
import { ConversationMenu } from "@/components/assistant/conversation-menu";
import { displayName, firstName } from "@/lib/names";
import { aiEnabled } from "@/server/ai/models";
import { latestConversation, listConversations, loadMessages, ownedConversation, withLiveActions } from "@/server/domain/assistant/conversations";

export const metadata = { title: "Cortex" };
export const dynamic = "force-dynamic";

/** Modo foco: o Cortex na tela inteira, com conversa por texto e voz (celular e computador). */
export default async function ModoFoco({ searchParams }: { searchParams: Promise<{ c?: string; q?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/entrar");
  const userId = session.user.id;
  const { c, q } = await searchParams;
  const conv = (c ? await ownedConversation(userId, c.slice(0, 40)) : null) ?? (await latestConversation(userId));
  const [{ messages }, list] = await Promise.all([withLiveActions(userId, await loadMessages(userId, conv.id)), listConversations(userId)]);
  const first = firstName(displayName(session.user.name, session.user.email));

  return (
    <div className="keep-dark focus-stage fixed inset-0 z-40 flex flex-col overflow-hidden bg-[radial-gradient(110%_70%_at_30%_30%,#0d2147_0%,#071021_50%,#050811_100%)]"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <NeuralStage className="flex min-h-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0"><p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon">Cortex · modo foco</p><CortexStatus className="mt-1 text-xs text-slate-400" /></div>
          <div className="flex items-center gap-2">
            <ConversationMenu current={conv.id} items={list.map((x) => ({ id: x.id, title: x.title ?? "Nova conversa", updatedAt: x.updatedAt.toISOString() }))} />
            <Link href="/" aria-label="Fechar modo foco" className="grid size-10 place-items-center rounded-full border border-line bg-wash/5 text-ink"><X className="size-5" /></Link>
          </div>
        </header>
        <div className="flex min-h-0 w-full flex-1 flex-col gap-2 px-4 pb-4 sm:px-6 lg:flex-row lg:gap-6 lg:px-10">
          <div className="flex shrink-0 flex-col items-center lg:min-w-0 lg:flex-1 lg:justify-center">
            <div data-neural-anchor className={messages.length ? "aspect-[4/5] w-[130px] lg:h-[min(78dvh,860px)] lg:w-auto" : "aspect-[4/5] w-[250px] sm:w-[320px] lg:h-[min(82dvh,900px)] lg:w-auto"}>
              <CortexAvatar immersive className="h-full w-full" priority />
            </div>
            {!messages.length && <p className="-mt-6 text-2xl font-light text-ink lg:-mt-10 lg:text-3xl">Olá, {first}.</p>}
          </div>
          <div className="flex min-h-0 flex-1 flex-col lg:max-w-[600px] lg:flex-none lg:basis-[42%] lg:py-4">
            <AssistantChat key={conv.id} conversationId={conv.id} initialMessages={messages} enabled={aiEnabled()} voiceMode initialInput={q?.slice(0, 500)} />
          </div>
        </div>
      </NeuralStage>
    </div>
  );
}
