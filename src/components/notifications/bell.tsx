"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";

/** Contador de avisos não lidos, compartilhado entre o menu e o topo do celular. */
let unread = 0;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
async function refresh() {
  try {
    const r = await fetch("/api/notificacoes/contagem", { cache: "no-store" });
    if (r.ok) { const j = (await r.json()) as { unread: number }; if (j.unread !== unread) { unread = j.unread; subs.forEach((f) => f()); } }
  } catch { /* sem rede: tenta depois */ }
}
export function refreshUnread() { void refresh(); }

export function useUnread() {
  const n = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => unread, () => 0);
  const path = usePathname();
  useEffect(() => {
    if (!timer) { void refresh(); timer = setInterval(refresh, 60_000); window.addEventListener("focus", refresh); }
  }, []);
  useEffect(() => { void refresh(); }, [path]);
  return n;
}

export function UnreadBadge({ className }: { className?: string }) {
  const n = useUnread();
  if (!n) return null;
  return <span data-unread={n} className={cn("grid min-w-5 place-items-center rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold leading-5 text-white", className)} aria-label={`${n} avisos não lidos`}>{n > 99 ? "99+" : n}</span>;
}

export function BellLink() {
  const path = usePathname();
  const n = useUnread();
  const on = path.startsWith("/notificacoes");
  return (
    <Link href="/notificacoes" aria-label={n ? `Avisos: ${n} não lidos` : "Avisos"} aria-current={on ? "page" : undefined}
      className={cn("relative grid size-10 place-items-center rounded-full border border-line bg-white/[0.04] text-slate-200", on && "border-neon/40 text-neon")}>
      <Bell className="size-[18px]" />
      {n > 0 && <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-5 text-white">{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}
