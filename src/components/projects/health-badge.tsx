import { LEVEL_LABEL } from "@/lib/projects/health";
import { cn } from "@/lib/utils";

export function HealthBadge({ level }: { level: keyof typeof LEVEL_LABEL }) {
  const c = { ok: "border-emerald-400/30 bg-emerald-500/10 text-emerald-200", attention: "border-amber-400/30 bg-amber-500/10 text-amber-200", risk: "border-rose-400/30 bg-rose-500/10 text-rose-200", idle: "border-line bg-white/5 text-slate-300" }[level];
  return <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium", c)}><span className="size-1.5 rounded-full bg-current" />{LEVEL_LABEL[level]}</span>;
}

export function Progress({ pct, color, label }: { pct: number; color?: string; label: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-white/5" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color ? `linear-gradient(90deg, ${color}99, ${color})` : undefined }} />
    </div>
  );
}
