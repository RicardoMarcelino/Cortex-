import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ title, icon, action, children, className }: {
  title?: string; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={cn("glass animate-fade-up rounded-2xl p-5", className)}>
      {(title || action) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-slate-400">
            {icon && <span className="text-neon">{icon}</span>}
            {title}
          </h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
