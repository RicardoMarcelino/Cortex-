"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/financas", label: "Lançamentos" },
  { href: "/financas/contas", label: "Contas a pagar" },
  { href: "/financas/cartoes", label: "Cartões" },
  { href: "/financas/radar", label: "Radar" },
  { href: "/financas/patrimonio", label: "Patrimônio" },
  { href: "/financas/metas", label: "Metas e planejamento" },
  { href: "/financas/importar", label: "Importar" },
  { href: "/financas/cadastros", label: "Contas e categorias" },
];

export function FinanceTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Seções de finanças" className="no-scrollbar -mx-4 mb-6 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {TABS.map((t) => {
        const active = t.href === "/financas" ? path === "/financas" : path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
            className={cn("whitespace-nowrap rounded-xl border px-3.5 py-2 text-sm transition", active ? "border-neon/40 bg-neon/10 text-white shadow-neon" : "border-line text-slate-400 hover:text-white")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
