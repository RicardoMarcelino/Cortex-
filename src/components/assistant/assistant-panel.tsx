"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { UIMessage } from "ai";
import { Loader2, Maximize2, PanelRightClose, PanelRightOpen, SquarePen } from "lucide-react";
import { CortexAvatar, CortexStatus } from "./avatar";
import { AssistantChat } from "./chat";
import { newConversationAction } from "@/app/(app)/assistente/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function persist(open: boolean) {
  document.cookie = `cortex-assistant=${open ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
}

type Loaded = { id: string; messages: UIMessage[]; enabled: boolean };

/** Painel fixo do Cortex Assistant (computador). Ocupa sua própria coluna: nunca cobre o conteúdo. */
export function AssistantPanel({ initialOpen, firstName }: { initialOpen: boolean; firstName: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(initialOpen);
  const [conv, setConv] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState(0);
  const toggle = () => { setOpen((v) => { persist(!v); return !v; }); };

  const load = async (id?: string) => {
    setFailed(false);
    try {
      const r = await fetch(`/api/assistente/conversa${id ? `?c=${encodeURIComponent(id)}` : ""}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setConv(await r.json());
    } catch { setFailed(true); }
  };
  const focus = path?.startsWith("/assistente") ?? false;
  // a lâmpada de tema encosta na borda do painel (ver .theme-lamp no globals.css)
  useEffect(() => { document.documentElement.dataset.rail = focus ? "none" : open ? "open" : "closed"; return () => { delete document.documentElement.dataset.rail; }; }, [focus, open]);
  useEffect(() => { if (open && !conv && !focus) void load(); }, [open, conv, focus]);
  // ao voltar do modo foco, recarrega (a conversa pode ter mudado lá)
  useEffect(() => { if (!focus) setConv(null); }, [focus]);

  const fresh = async () => { const { id } = await newConversationAction(); setConv(null); await load(id); };

  if (focus) return null; // no modo foco o Cortex ocupa a tela inteira

  if (!open) {
    return (
      <aside className="sticky top-0 hidden h-dvh w-14 shrink-0 flex-col items-center gap-3 border-l border-line bg-abyss/60 py-5 backdrop-blur-xl xl:flex">
        <Button variant="subtle" size="icon" onClick={toggle} aria-label="Abrir o Cortex Assistant" title="Abrir o Cortex Assistant"><PanelRightOpen /></Button>
        <div className="mt-2 size-9 overflow-hidden rounded-full ring-1 ring-neon/40"><CortexAvatar compact className="h-full w-full" /></div>
      </aside>
    );
  }

  const empty = count === 0;
  return (
    <aside className="sticky top-0 hidden h-dvh w-[360px] shrink-0 flex-col border-l border-line bg-abyss/60 backdrop-blur-xl xl:flex 2xl:w-[400px]" aria-label="Cortex Assistant">
      <header className="flex items-center justify-between px-5 pt-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-neon">Cortex Assistant</p>
          <CortexStatus className="mt-1 text-xs text-slate-400" />
        </div>
        <div className="flex gap-1">
          <Button variant="subtle" size="icon" onClick={fresh} aria-label="Nova conversa" title="Nova conversa"><SquarePen /></Button>
          <Button asChild variant="subtle" size="icon" aria-label="Modo foco" title="Modo foco"><Link href={conv ? `/assistente?c=${conv.id}` : "/assistente"}><Maximize2 /></Link></Button>
          <Button variant="subtle" size="icon" onClick={toggle} aria-label="Recolher o painel" title="Recolher o painel"><PanelRightClose /></Button>
        </div>
      </header>

      <CortexAvatar className={cn("mx-auto mt-1 aspect-[4/5] shrink-0 transition-all duration-500", empty ? "w-full max-w-[280px]" : "w-[150px]")} priority />
      {empty && <p className="-mt-6 text-center text-lg font-medium text-ink">Olá, {firstName}.</p>}

      <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-2">
        {conv ? (
          <AssistantChat key={conv.id} conversationId={conv.id} initialMessages={conv.messages} enabled={conv.enabled} compact onCount={setCount} />
        ) : failed ? (
          <p className="m-auto text-center text-sm text-slate-400">Não consegui abrir a conversa. <button type="button" className="text-neon" onClick={() => load()}>Tentar de novo</button></p>
        ) : (
          <p className="m-auto flex items-center gap-2 text-sm text-slate-400"><Loader2 className="size-4 animate-spin" />Abrindo conversa...</p>
        )}
      </div>
    </aside>
  );
}

export function AssistantPanelSkeleton({ className }: { className?: string }) {
  return <div className={cn("hidden xl:block", className)} />;
}
