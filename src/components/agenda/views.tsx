import Link from "next/link";
import { CloudOff, Repeat, RefreshCw, Star } from "lucide-react";
import type { FeedItem } from "@/server/domain/agenda/feed";
import { addDays } from "@/lib/tz";
import { instantToLocal, minutesOfDay } from "@/lib/agenda/time";
import { layoutColumns } from "@/lib/agenda/overlap";
import { dateBR, money, weekdayShort } from "@/lib/format";
import { cn } from "@/lib/utils";
import { look } from "./kinds";

const HOUR = 56; // px por hora na grade

function Chip({ i, compact }: { i: FeedItem; compact?: boolean }) {
  const l = look(i);
  return (
    <Link href={i.href} title={`${i.title}${i.amount ? ` · ${money(i.amount)}` : ""}`}
      className={cn("flex min-w-0 items-center gap-1.5 rounded-md border-l-2 bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-slate-200 hover:bg-white/[0.08]", i.overdue && "bg-rose-500/10 text-rose-100")}
      style={{ borderColor: l.color }}>
      {i.event?.isImportantDate && <Star className="size-3 shrink-0 text-amber-300" />}
      <span className="truncate">{i.title}</span>
      {!compact && i.amount ? <span className="tabular ml-auto shrink-0 font-mono text-[10px] text-slate-400">{money(i.amount)}</span> : null}
    </Link>
  );
}

function SyncMark({ i }: { i: FeedItem }) {
  if (i.event?.syncStatus === "PENDING_PUSH") return <RefreshCw className="size-3 shrink-0 text-amber-300" aria-label="aguardando envio ao Google" />;
  if (i.event?.syncStatus === "CONFLICT") return <CloudOff className="size-3 shrink-0 text-rose-300" aria-label="conflito" />;
  return null;
}

/** Grade de horários para 1 dia (visão dia) ou 7 dias (visão semana). */
export function TimeGrid({ days, items, timezone, today, nowMin }: { days: string[]; items: FeedItem[]; timezone: string; today: string; nowMin: number }) {
  const isAllDayish = (i: FeedItem) => i.allDay || i.end.getTime() - i.start.getTime() >= 86_400_000;
  const timed = items.filter((i) => !isAllDayish(i));
  const startH = Math.min(7, ...timed.map((i) => Math.floor(minutesOfDay(i.start, timezone) / 60)));
  const endH = Math.max(22, ...timed.map((i) => Math.ceil(Math.min(1440, minutesOfDay(i.end, timezone) || 1440) / 60)));
  const hours = Array.from({ length: endH - startH }, (_, k) => startH + k);
  const cols = days.length === 1 ? "grid-cols-[3.5rem_1fr]" : "grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]";

  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className={cn("grid border-b border-line bg-white/[0.02]", cols)}>
        <div />
        {days.map((d) => (
          <Link key={d} href={`/agenda?v=dia&d=${d}`} className={cn("border-l border-line px-2 py-2 text-center", d === today && "bg-neon/[0.06]")}>
            <span className="block font-mono text-[10px] uppercase tracking-widest text-slate-500">{weekdayShort(d)}</span>
            <span className={cn("mx-auto mt-0.5 grid size-7 place-items-center rounded-full text-sm", d === today ? "bg-neon font-semibold text-abyss" : "text-white")}>{Number(d.slice(8))}</span>
          </Link>
        ))}
      </div>
      <div className={cn("grid border-b border-line", cols)}>
        <div className="px-1 py-1.5 text-right font-mono text-[9px] uppercase text-slate-600">dia todo</div>
        {days.map((d) => (
          <div key={d} className="min-h-8 space-y-1 border-l border-line p-1">
            {items.filter((i) => isAllDayish(i) && (i.day === d || (i.allDay && i.day <= d && instantToLocal(new Date(i.end.getTime() - 1), timezone).date >= d))).map((i) => <Chip key={i.key + d} i={i} compact={days.length > 1} />)}
          </div>
        ))}
      </div>
      <div className={cn("relative grid max-h-[68vh] overflow-y-auto", cols)}>
        <div>{hours.map((h) => <div key={h} style={{ height: HOUR }} className="pr-2 text-right font-mono text-[10px] text-slate-600">{String(h).padStart(2, "0")}:00</div>)}</div>
        {days.map((d) => {
          const dayItems = layoutColumns(timed.filter((i) => i.day === d));
          return (
            <div key={d} className={cn("relative border-l border-line", d === today && "bg-neon/[0.025]")} style={{ height: hours.length * HOUR }}>
              {hours.map((h) => <div key={h} style={{ top: (h - startH) * HOUR }} className="absolute inset-x-0 border-t border-line/60" />)}
              {d === today && nowMin >= startH * 60 && nowMin <= endH * 60 && <div className="absolute inset-x-0 z-10 h-px bg-rose-400 shadow-[0_0_6px_#fb7185]" style={{ top: ((nowMin - startH * 60) / 60) * HOUR }} />}
              {dayItems.map((i) => {
                const s = minutesOfDay(i.start, timezone); const sameDay = instantToLocal(i.end, timezone).date === d;
                const e = sameDay ? Math.max(s + 20, minutesOfDay(i.end, timezone)) : endH * 60;
                const l = look(i);
                return (
                  <Link key={i.key} href={i.href} className="absolute z-[5] overflow-hidden rounded-lg border px-1.5 py-1 text-[11px] leading-tight text-white transition hover:z-20 hover:brightness-125"
                    style={{ top: ((s - startH * 60) / 60) * HOUR + 1, height: ((e - s) / 60) * HOUR - 2, left: `calc(${(i.col / i.cols) * 100}% + 2px)`, width: `calc(${100 / i.cols}% - 4px)`, background: `${l.color}26`, borderColor: `${l.color}80` }}>
                    <span className="flex items-center gap-1 font-medium">{i.event?.recurring && <Repeat className="size-3 shrink-0 opacity-70" />}<span className="truncate">{i.title}</span><SyncMark i={i} /></span>
                    <span className="block truncate text-[10px] text-slate-300">{instantToLocal(i.start, timezone).time}–{instantToLocal(i.end, timezone).time}{i.sub ? ` · ${i.sub}` : ""}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MonthGrid({ first, month, items, today }: { first: string; month: string; items: FeedItem[]; today: string }) {
  const days = Array.from({ length: 42 }, (_, k) => addDays(first, k));
  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="grid grid-cols-7 border-b border-line bg-white/[0.02]">
        {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((w) => <div key={w} className="py-2 text-center font-mono text-[10px] uppercase tracking-widest text-slate-500">{w}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = items.filter((i) => i.day === d);
          return (
            <div key={d} className={cn("min-h-16 border-b border-l border-line p-1 first:border-l-0 sm:min-h-28", d.slice(0, 7) !== month && "bg-black/20 opacity-50", d === today && "bg-neon/[0.06]")}>
              <Link href={`/agenda?v=dia&d=${d}`} className={cn("mb-1 grid size-6 place-items-center rounded-full text-xs", d === today ? "bg-neon font-semibold text-abyss" : "text-slate-300 hover:bg-white/10")}>{Number(d.slice(8))}</Link>
              <div className="hidden space-y-0.5 sm:block">
                {list.slice(0, 3).map((i) => <Chip key={i.key} i={i} compact />)}
                {list.length > 3 && <Link href={`/agenda?v=dia&d=${d}`} className="block px-1 text-[10px] text-slate-400 hover:text-white">+{list.length - 3} mais</Link>}
              </div>
              <div className="flex flex-wrap gap-0.5 sm:hidden">{list.slice(0, 6).map((i) => <span key={i.key} className="size-1.5 rounded-full" style={{ background: look(i).color }} />)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DayList({ days, items, timezone, today }: { days: string[]; items: FeedItem[]; timezone: string; today: string }) {
  const withItems = days.filter((d) => items.some((i) => i.day === d) || d === today);
  if (!items.length) return <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-slate-500">Nada marcado neste período. Toque em <b className="text-slate-300">Novo evento</b> para adicionar.</p>;
  return (
    <div className="space-y-4">
      {withItems.map((d) => (
        <section key={d}>
          <h3 className={cn("mb-1.5 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em]", d === today ? "text-neon" : "text-slate-500")}>
            {d === today ? "Hoje" : d === addDays(today, 1) ? "Amanhã" : weekdayShort(d)}, {dateBR(d, { day: "2-digit", month: "long" })}
          </h3>
          <ul className="space-y-1.5">
            {items.filter((i) => i.day === d).map((i) => {
              const l = look(i);
              return (
                <li key={i.key}>
                  <Link href={i.href} className="flex items-center gap-3 rounded-xl border border-line bg-white/[0.02] p-2.5 hover:border-neon/30">
                    <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: l.color }} />
                    <span className="w-12 shrink-0 font-mono text-xs text-slate-300">{i.allDay ? "dia" : instantToLocal(i.start, timezone).time}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm text-slate-100">{i.event?.isImportantDate && <Star className="size-3.5 text-amber-300" />}{i.event?.recurring && <Repeat className="size-3.5 text-slate-500" />}<span className="truncate">{i.title}</span><SyncMark i={i} /></span>
                      <span className="block truncate text-xs text-slate-500">{l.label}{i.sub ? ` · ${i.sub}` : ""}{i.overdue ? " · vencido" : ""}</span>
                    </span>
                    {i.amount ? <span className={cn("tabular shrink-0 font-mono text-sm", i.overdue ? "text-rose-300" : "text-slate-200")}>{money(i.amount)}</span> : null}
                    {i.isDemo && <span className="rounded-full border border-amber-400/30 px-1.5 text-[10px] text-amber-200">demo</span>}
                  </Link>
                </li>
              );
            })}
            {d === today && !items.some((i) => i.day === d) && <li className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-slate-500">Nada para hoje.</li>}
          </ul>
        </section>
      ))}
    </div>
  );
}
