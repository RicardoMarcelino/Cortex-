import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { money } from "@/lib/format";
import { CountUp } from "@/components/fx/count-up";

export const inputCls = "h-10 w-full rounded-xl border border-line bg-white/[0.03] px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-neon/50 focus:ring-2 focus:ring-neon/15";
export const labelCls = "mb-1.5 block font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400";

export function Field({ label, htmlFor, children, className }: { label: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return <div className={className}><label className={labelCls} htmlFor={htmlFor}>{label}</label>{children}</div>;
}

export function Money({ value, signed, className }: { value: number; signed?: "in" | "out"; className?: string }) {
  return <span className={cn("tabular font-mono", signed === "in" && "text-emerald-300", signed === "out" && "text-rose-300", className)}>{signed === "in" ? "+ " : signed === "out" ? "− " : ""}{money(value)}</span>;
}

export function Tag({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "red" | "amber" | "cyan" }) {
  const c = { slate: "border-line bg-white/5 text-slate-300", green: "border-emerald-400/30 bg-emerald-500/10 text-emerald-200", red: "border-rose-400/30 bg-rose-500/10 text-rose-200", amber: "border-amber-400/30 bg-amber-500/10 text-amber-200", cyan: "border-neon/30 bg-neon/10 text-cyan-100" }[tone];
  return <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", c)}>{children}</span>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}

export function Stat({ label, value, tone, sub }: { label: string; value: number; tone?: "in" | "out"; sub?: string }) {
  return (
    <div className="glass rounded-2xl p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <p className={cn("tabular mt-2 font-mono text-xl font-semibold", tone === "in" ? "text-emerald-300" : tone === "out" ? "text-rose-300" : "text-white")}><CountUp value={value} /></p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}
