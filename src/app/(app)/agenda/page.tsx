import Link from "next/link";
import { AlertTriangle, CalendarPlus, ChevronLeft, ChevronRight, Link2, Info } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { agendaFeed, agendaInsights } from "@/server/domain/agenda/feed";
import { DayList, MonthGrid, TimeGrid } from "@/components/agenda/views";
import { SyncButton } from "@/components/agenda/sync-button";
import { addDays, addMonths } from "@/lib/tz";
import { minutesOfDay, weekStart } from "@/lib/agenda/time";
import { dateBR } from "@/lib/format";
import { monthLabel } from "@/lib/finance/month-param";
import { cn } from "@/lib/utils";

export const metadata = { title: "Agenda" };
export const dynamic = "force-dynamic";

type View = "dia" | "semana" | "mes" | "lista";
const VIEWS: { v: View; label: string }[] = [{ v: "dia", label: "Dia" }, { v: "semana", label: "Semana" }, { v: "mes", label: "Mês" }, { v: "lista", label: "Lista" }];

export default async function Agenda({ searchParams }: { searchParams: Promise<{ v?: string; d?: string }> }) {
  const sp = await searchParams;
  const { userId, timezone, today } = await currentUser();
  const view: View = (["dia", "semana", "mes", "lista"] as const).includes(sp.v as View) ? (sp.v as View) : "semana";
  const d = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : today;

  const month = d.slice(0, 7);
  const range = view === "dia" ? [d, d] : view === "semana" ? [weekStart(d), addDays(weekStart(d), 6)] : view === "mes" ? [weekStart(`${month}-01`), addDays(weekStart(`${month}-01`), 41)] : [d, addDays(d, 13)];
  const step = (n: number) => view === "dia" ? addDays(d, n) : view === "semana" ? addDays(d, 7 * n) : view === "mes" ? addMonths(`${month}-01`, n) : addDays(d, 14 * n);
  const label = view === "mes" ? monthLabel(month) : view === "dia" ? dateBR(d, { weekday: "long", day: "2-digit", month: "long" }) : `${dateBR(range[0], { day: "2-digit", month: "short" })} – ${dateBR(range[1], { day: "2-digit", month: "short", year: "numeric" })}`;

  const [items, conns] = await Promise.all([
    agendaFeed(userId, timezone, range[0], range[1], today),
    db.calendarConnection.findMany({ where: { userId, syncEnabled: true }, include: { integration: { select: { status: true, lastError: true } } } }),
  ]);
  const insights = await agendaInsights(userId, items, today);
  const days = Array.from({ length: view === "dia" ? 1 : view === "semana" ? 7 : 14 }, (_, k) => addDays(range[0], k));
  const pending = await db.event.count({ where: { userId, syncStatus: "PENDING_PUSH" } });
  const lastSync = conns.map((c) => c.lastSyncedAt).filter(Boolean).sort().at(-1) as Date | undefined;
  const syncError = conns.find((c) => c.integration.lastError || c.integration.status !== "active")?.integration;
  const href = (o: { v?: View; d?: string }) => `/agenda?v=${o.v ?? view}&d=${o.d ?? d}`;
  const nav = "grid size-9 place-items-center rounded-xl border border-line text-slate-300 hover:border-neon/40 hover:text-white";

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Módulo C</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Agenda Inteligente</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {conns.length > 0 ? <SyncButton lastSync={lastSync?.toISOString() ?? null} pending={pending} /> : (
            <Link href="/agenda/conexoes" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-3 text-sm text-slate-300 hover:border-neon/40 hover:text-white"><Link2 className="size-4" />Conectar Google Agenda</Link>
          )}
          <Link href={`/agenda/evento/novo?d=${view === "semana" || view === "mes" ? (d >= range[0] && d <= range[1] ? d : range[0]) : d}`} className="inline-flex h-10 items-center gap-2 rounded-xl bg-neon px-4 text-sm font-medium text-abyss shadow-neon hover:brightness-110"><CalendarPlus className="size-4" />Novo evento</Link>
        </div>
      </header>

      {syncError && <p className="mb-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100"><AlertTriangle className="size-4 shrink-0" />{syncError.status !== "active" ? "A conexão com o Google expirou." : `Última sincronização com problema: ${syncError.lastError}`} <Link href="/agenda/conexoes" className="underline">Ver conexão</Link></p>}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={href({ d: step(-1) })} className={nav} aria-label="Anterior"><ChevronLeft className="size-4" /></Link>
          <Link href={href({ d: today })} className="h-9 rounded-xl border border-line px-3 text-sm leading-9 text-slate-300 hover:border-neon/40 hover:text-white">Hoje</Link>
          <Link href={href({ d: step(1) })} className={nav} aria-label="Próximo"><ChevronRight className="size-4" /></Link>
          <h2 className="ml-1 text-base font-medium text-white">{label.charAt(0).toUpperCase() + label.slice(1)}</h2>
        </div>
        <nav aria-label="Visualização" className="flex rounded-xl border border-line p-0.5">
          {VIEWS.map((x) => <Link key={x.v} href={href({ v: x.v })} aria-current={x.v === view ? "page" : undefined} className={cn("rounded-lg px-3 py-1.5 text-sm", x.v === view ? "bg-neon/15 text-white" : "text-slate-400 hover:text-white")}>{x.label}</Link>)}
        </nav>
      </div>

      {insights.length > 0 && (
        <ul className="mb-4 space-y-1.5">
          {insights.map((i, k) => (
            <li key={k} className={cn("flex items-start gap-2 rounded-xl border px-3 py-2 text-sm", i.tone === "red" ? "border-rose-400/30 bg-rose-500/10 text-rose-100" : i.tone === "amber" ? "border-amber-400/30 bg-amber-500/10 text-amber-100" : "border-neon/25 bg-neon/[0.06] text-cyan-50")}>
              {i.tone === "cyan" ? <Info className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
              <span>{i.day && <Link href={href({ v: "dia", d: i.day })} className="mr-1 font-medium underline-offset-2 hover:underline">{dateBR(i.day, { weekday: "short", day: "2-digit", month: "2-digit" })}:</Link>}{i.text}</span>
            </li>
          ))}
        </ul>
      )}

      {view === "mes" ? <MonthGrid first={range[0]} month={month} items={items} today={today} /> : view === "lista" ? <DayList days={days} items={items} timezone={timezone} today={today} /> : (
        <>
          <div className="hidden md:block"><TimeGrid days={days} items={items} timezone={timezone} today={today} nowMin={minutesOfDay(new Date(), timezone)} /></div>
          <div className="md:hidden"><DayList days={days} items={items} timezone={timezone} today={today} /></div>
        </>
      )}

      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        {[["#00F0FF", "pessoal"], ["#3b82f6", "profissional"], ["#fb7185", "contas"], ["#f59e0b", "faturas"], ["#a78bfa", "tarefas"], ["#34d399", "marcos de projeto"]].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: c }} />{l}</span>)}
      </p>
    </div>
  );
}
