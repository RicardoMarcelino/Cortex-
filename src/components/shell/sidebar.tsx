"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import { Logo } from "@/components/logo";
import { NAV, isActivePath, isAvailable } from "@/lib/nav";
import { UnreadBadge } from "@/components/notifications/bell";
import { cn } from "@/lib/utils";
import { openCommandPalette } from "./command-palette";

function persist(collapsed: boolean) {
  document.cookie = `cortex-sidebar=${collapsed ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
}

export function Sidebar({ initialCollapsed, userName, userImage }: { initialCollapsed: boolean; userName: string; userImage: string | null }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () => setCollapsed((v) => { persist(!v); return !v; });

  return (
    <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-abyss/60 py-5 backdrop-blur-xl transition-[width] duration-200 lg:flex", collapsed ? "w-[76px] px-3" : "w-64 px-4")}>
      <Link href="/" className={cn("mb-6 flex", collapsed ? "justify-center" : "px-2")} aria-label="CORTEX AI — início"><Logo compact={collapsed} /></Link>

      <button onClick={openCommandPalette}
        className={cn("mb-5 flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] text-sm text-slate-400 transition hover:border-neon/40 hover:text-slate-200", collapsed ? "justify-center p-2.5" : "px-3 py-2.5")}
        aria-label="Buscar (Ctrl K)" title="Buscar (Ctrl K)">
        <Search className="size-4" />
        {!collapsed && <><span>Buscar</span><kbd className="ml-auto rounded border border-line px-1.5 font-mono text-[10px]">Ctrl K</kbd></>}
      </button>

      <nav className="flex flex-1 flex-col gap-1" aria-label="Menu principal">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = isActivePath(path, item.href);
          const available = isAvailable(item);
          const inner = (
            <>
              <Icon className={cn("size-[18px] shrink-0", active ? "text-neon" : "text-slate-500")} />
              {!collapsed && <span className="truncate">{item.label}</span>}
              {!collapsed && !available && <span className="ml-auto rounded-md border border-line px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-500">Etapa {item.stage}</span>}
              {item.href === "/notificacoes" && available && <UnreadBadge className={collapsed ? "absolute right-1 top-1" : "ml-auto"} />}
              {!collapsed && active && item.href !== "/notificacoes" && <span className="ml-auto size-1.5 rounded-full bg-neon shadow-[0_0_8px_var(--color-neon)]" />}
            </>
          );
          const cls = cn("relative flex items-center gap-3 rounded-xl text-sm transition", collapsed ? "justify-center p-2.5" : "px-3 py-2.5",
            active ? "bg-gradient-to-r from-neon/12 to-transparent text-white shadow-neon" : available ? "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100" : "cursor-not-allowed text-slate-600");
          return available ? (
            <Link key={item.href} href={item.href} className={cls} title={collapsed ? item.label : undefined} aria-current={active ? "page" : undefined}>{inner}</Link>
          ) : (
            <span key={item.href} className={cls} title={`${item.label} chega na Etapa ${item.stage}`} aria-disabled="true">{inner}</span>
          );
        })}
      </nav>

      <div className={cn("mt-4 flex items-center gap-3 rounded-xl border border-line bg-white/[0.02]", collapsed ? "justify-center p-2" : "p-3")}>
        <Avatar name={userName} image={userImage} />
        {!collapsed && <span className="min-w-0"><span className="block truncate text-sm text-slate-200">{userName}</span><span className="block font-mono text-[10px] uppercase tracking-wider text-emerald-400">online</span></span>}
      </div>
      <button onClick={toggle} className="mt-3 flex items-center justify-center gap-2 rounded-lg py-2 text-xs text-slate-500 transition hover:text-slate-200"
        aria-label={collapsed ? "Expandir menu" : "Recolher menu"} title={collapsed ? "Expandir menu" : "Recolher menu"}>
        {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" />Recolher menu</>}
      </button>
    </aside>
  );
}

export function Avatar({ name, image, size = 36 }: { name: string; image: string | null; size?: number }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" width={size} height={size} className="shrink-0 rounded-full ring-1 ring-neon/30" referrerPolicy="no-referrer" />
  ) : (
    <span style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-tech to-cyan-500 text-sm font-semibold text-white">{initial}</span>
  );
}
