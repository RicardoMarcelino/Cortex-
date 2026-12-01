"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, Settings } from "lucide-react";
import { Logo } from "@/components/logo";
import { MOBILE_NAV, NAV, isActivePath, isAvailable } from "@/lib/nav";
import { BellLink } from "@/components/notifications/bell";
import { cn } from "@/lib/utils";
import { useCortexThinking } from "@/lib/cortex-activity";
import { openCommandPalette } from "./command-palette";

const FULLSCREEN = ["/assistente"];

export function MobileHeader() {
  const path = usePathname();
  if (FULLSCREEN.includes(path)) return null;
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-void/85 px-4 py-3 backdrop-blur-xl lg:hidden"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
      <Link href="/" aria-label="Início"><Logo /></Link>
      <span className="flex items-center gap-2">
        <BellLink />
        <button onClick={openCommandPalette} aria-label="Buscar" className="grid size-10 place-items-center rounded-full border border-line bg-white/[0.04] text-slate-200"><Search className="size-[18px]" /></button>
        <Link href="/configuracoes" aria-label="Ajustes" aria-current={path.startsWith("/configuracoes") ? "page" : undefined} className={cn("grid size-10 place-items-center rounded-full border border-line bg-white/[0.04] text-slate-200", path.startsWith("/configuracoes") && "border-neon/40 text-neon")}><Settings className="size-[18px]" /></Link>
      </span>
    </header>
  );
}

export function MobileNav() {
  const path = usePathname();
  const think = useCortexThinking();
  if (FULLSCREEN.includes(path)) return null;
  const items = MOBILE_NAV.map((href) => NAV.find((n) => n.href === href)!);
  return (
    <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-abyss/95 backdrop-blur-2xl lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2 pt-1.5 pb-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActivePath(path, item.href);
          const available = isAvailable(item);
          if (item.href === "/assistente") {
            return (
              <Link key={item.href} href={item.href} aria-label="Falar com o Cortex" className="flex flex-col items-center">
                <span className="relative -mt-6 grid size-14 place-items-center">
                  <span aria-hidden="true" className={cn("absolute -inset-1.5 rounded-full bg-[conic-gradient(from_0deg,transparent,#00f0ff,#a78bfa,transparent_70%)] opacity-70 blur-[1px]", think ? "animate-spin-fast opacity-100" : "animate-spin-slow")} />
                  <span className={cn("relative grid size-14 place-items-center rounded-full bg-gradient-to-br from-tech to-cyan-500 text-white shadow-[0_10px_30px_-6px_rgb(0_240_255/0.8)] ring-4 ring-abyss", think && "animate-glow-fast")}><Icon className="size-6" /></span>
                </span>
                <span className="mt-0.5 text-[10px] text-slate-400">{think ? "Pensando" : "Cortex"}</span>
              </Link>
            );
          }
          const cls = cn("flex flex-col items-center gap-1 py-1.5 text-[10px]", active ? "text-white" : available ? "text-slate-500" : "text-slate-700");
          const inner = <><Icon className={cn("size-5", active && "text-neon drop-shadow-[0_0_6px_var(--color-neon)]")} />{item.label}</>;
          return available
            ? <Link key={item.href} href={item.href} className={cls} aria-current={active ? "page" : undefined}>{inner}</Link>
            : <span key={item.href} className={cls} aria-disabled="true" title={`Chega na Etapa ${item.stage}`}>{inner}</span>;
        })}
      </div>
    </nav>
  );
}
