"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { History, Plus, Trash2 } from "lucide-react";
import { archiveConversationAction, newConversationAction } from "@/app/(app)/assistente/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Lista de conversas do modo foco: abrir, começar uma nova e tirar da lista. */
export function ConversationMenu({ current, items }: { current: string; items: { id: string; title: string; updatedAt: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const fresh = () => start(async () => { const { id } = await newConversationAction(); setOpen(false); router.push(`/assistente?c=${id}`); });
  const remove = (id: string) => start(async () => {
    if (!confirm("Tirar esta conversa da lista? As ações já gravadas continuam onde estão.")) return;
    await archiveConversationAction(id);
    if (id === current) router.push("/assistente"); else router.refresh();
  });

  return (
    <div ref={box} className="relative">
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" onClick={fresh} disabled={pending}><Plus />Nova</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}><History />Conversas</Button>
      </div>
      {open && (
        <div className="glass absolute right-0 top-10 z-10 max-h-[60vh] w-72 overflow-y-auto rounded-2xl p-1.5">
          {items.length === 0 && <p className="p-3 text-sm text-slate-400">Nenhuma conversa ainda.</p>}
          {items.map((c) => (
            <div key={c.id} className={cn("group flex items-center gap-1 rounded-xl", c.id === current && "bg-white/[0.06]")}>
              <Link href={`/assistente?c=${c.id}`} onClick={() => setOpen(false)} className="min-w-0 flex-1 px-3 py-2">
                <span className="block truncate text-sm text-white">{c.title}</span>
                <span className="text-[11px] text-slate-500">{new Date(c.updatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
              </Link>
              <button type="button" aria-label="Tirar da lista" title="Tirar da lista" onClick={() => remove(c.id)} className="mr-1 rounded-lg p-2 text-slate-500 hover:bg-white/5 hover:text-rose-300"><Trash2 className="size-3.5" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
