import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ymAdd } from "@/lib/finance/dates";
import { monthLabel } from "@/lib/finance/month-param";

export function MonthNav({ ym, base, extra = "" }: { ym: string; base: string; extra?: string }) {
  const href = (m: string) => `${base}?mes=${m}${extra}`;
  const btn = "grid size-9 place-items-center rounded-xl border border-line text-slate-300 hover:border-neon/40 hover:text-white";
  return (
    <div className="flex items-center gap-2">
      <Link href={href(ymAdd(ym, -1))} className={btn} aria-label="Mês anterior"><ChevronLeft className="size-4" /></Link>
      <span className="min-w-36 text-center text-sm font-medium text-white">{monthLabel(ym)}</span>
      <Link href={href(ymAdd(ym, 1))} className={btn} aria-label="Próximo mês"><ChevronRight className="size-4" /></Link>
    </div>
  );
}
