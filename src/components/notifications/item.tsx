"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import { markReadAction } from "@/app/(app)/notificacoes/actions";
import { refreshUnread } from "./bell";
import { cn } from "@/lib/utils";

/** Um aviso: tocar marca como lido e abre o lugar certo. */
export function NotificationItem({ id, title, body, link, unread, when, icon, typeLabel }: {
  id: string; title: string; body: string; link: string | null; unread: boolean; when: string; icon: ReactNode; typeLabel: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const open = () => start(async () => {
    if (unread) { await markReadAction(id); refreshUnread(); }
    if (link) router.push(link); else router.refresh();
  });
  const t = new Date(when).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <li data-unread={unread || undefined}>
      <button type="button" onClick={open} disabled={pending} className={cn("flex w-full items-start gap-3 rounded-xl border p-3 text-left transition hover:border-neon/30",
        unread ? "border-neon/25 bg-neon/[0.05]" : "border-line bg-white/[0.02]")}>
        <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", unread ? "bg-neon/15 text-neon" : "bg-white/5 text-slate-500")}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className={cn("min-w-0 break-words text-sm", unread ? "font-medium text-white" : "text-slate-300")}>{title}</span>
            {unread && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-neon" aria-label="não lido" />}
          </span>
          {body && <span className="mt-0.5 block break-words text-xs text-slate-400">{body}</span>}
          <span className="mt-1 block font-mono text-[10px] uppercase tracking-wider text-slate-600">{typeLabel} · {t}</span>
        </span>
      </button>
    </li>
  );
}
