/**
 * Repetição de eventos no padrão iCalendar (RFC 5545), no subconjunto que a Agenda oferece:
 * FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, BYDAY (semanal), COUNT, UNTIL.
 * A expansão acontece no horário de parede do fuso do evento: "toda segunda às 9h" continua às 9h.
 */
import { addDays, diffDays } from "@/lib/tz";
import { instantToLocal, localToInstant, weekStart, weekdayOf } from "./time";

export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Recurrence = { freq: Freq; interval: number; byDay: number[]; count: number | null; until: string | null };

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function parseRRule(rule: string | null | undefined): Recurrence | null {
  if (!rule) return null;
  const parts = Object.fromEntries(rule.replace(/^RRULE:/i, "").split(";").map((kv) => kv.split("=") as [string, string]).filter(([k, v]) => k && v).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(parts.FREQ)) return null;
  const interval = Math.max(1, Math.min(99, Number(parts.INTERVAL ?? 1) || 1));
  const byDay = (parts.BYDAY ?? "").split(",").map((d: string) => DAYS.indexOf(d.slice(-2))).filter((d: number) => d >= 0).sort();
  const count = parts.COUNT ? Math.max(1, Math.min(999, Number(parts.COUNT) || 1)) : null;
  const u = parts.UNTIL?.match(/^(\d{4})(\d{2})(\d{2})/);
  return { freq: parts.FREQ as Freq, interval, byDay, count, until: u ? `${u[1]}-${u[2]}-${u[3]}` : null };
}

export function buildRRule(r: Recurrence): string {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.freq === "WEEKLY" && r.byDay.length) parts.push(`BYDAY=${[...new Set(r.byDay)].sort().map((d) => DAYS[d]).join(",")}`);
  if (r.count) parts.push(`COUNT=${r.count}`);
  else if (r.until) parts.push(`UNTIL=${r.until.replaceAll("-", "")}T235959Z`);
  return parts.join(";");
}

export function describeRRule(rule: string | null | undefined): string | null {
  const r = parseRRule(rule);
  if (!r) return null;
  const names = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const every = { DAILY: ["Todo dia", "dias"], WEEKLY: ["Toda semana", "semanas"], MONTHLY: ["Todo mês", "meses"], YEARLY: ["Todo ano", "anos"] }[r.freq];
  let s = r.interval > 1 ? `A cada ${r.interval} ${every[1]}` : every[0];
  if (r.freq === "WEEKLY" && r.byDay.length) s += r.byDay.join() === "1,2,3,4,5" ? ", dias úteis" : `: ${r.byDay.map((d) => names[d]).join(", ")}`;
  if (r.count) s += `, ${r.count} vezes`;
  else if (r.until) s += `, até ${r.until.split("-").reverse().join("/")}`;
  return s;
}

function lastDay(y: number, m: number) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

/** Datas locais (YYYY-MM-DD) geradas pela regra a partir da data inicial, em ordem, até `toDate`. */
export function* ruleDates(startDate: string, r: Recurrence, toDate: string): Generator<string> {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  let produced = 0;
  const done = (d: string) => (r.until !== null && d > r.until) || d > toDate || (r.count !== null && produced >= r.count);
  for (let step = 0; step < 5000; step++) {
    let batch: string[] = [];
    if (r.freq === "DAILY") batch = [addDays(startDate, step * r.interval)];
    else if (r.freq === "WEEKLY") {
      const ws = addDays(weekStart(startDate), step * 7 * r.interval);
      const days = r.byDay.length ? r.byDay : [weekdayOf(startDate)];
      batch = days.map((wd) => addDays(ws, (wd + 6) % 7)).sort().filter((d) => d >= startDate);
    } else if (r.freq === "MONTHLY") {
      const idx = sm - 1 + step * r.interval; const y = sy + Math.floor(idx / 12); const m = (idx % 12) + 1;
      if (sd <= lastDay(y, m)) batch = [`${y}-${String(m).padStart(2, "0")}-${String(sd).padStart(2, "0")}`];
      else if (`${y}-${String(m).padStart(2, "0")}-01` > toDate) return;
    } else {
      const y = sy + step * r.interval;
      if (sd <= lastDay(y, sm)) batch = [`${y}-${String(sm).padStart(2, "0")}-${String(sd).padStart(2, "0")}`];
      else if (`${y}-01-01` > toDate) return;
    }
    for (const d of batch) { if (done(d)) return; produced++; yield d; }
  }
}

export type Occurrence = { start: Date; end: Date; recurring: boolean };

/**
 * Ocorrências de um evento (único ou repetido) que tocam a janela [from, to).
 * `exDates` remove ocorrências pelo instante de início (como o EXDATE do iCalendar).
 */
export function expandEvent(e: { startAt: Date; endAt: Date | null; allDay: boolean; rrule: string | null; exDates: Date[]; timezone: string }, from: Date, to: Date, max = 400): Occurrence[] {
  const duration = Math.max(0, (e.endAt ?? e.startAt).getTime() - e.startAt.getTime()) || (e.allDay ? 86_400_000 : 0);
  const r = parseRRule(e.rrule);
  if (!r) {
    const end = new Date(e.startAt.getTime() + duration);
    return e.startAt < to && (end > from || e.startAt >= from) ? [{ start: e.startAt, end, recurring: false }] : [];
  }
  const local = instantToLocal(e.startAt, e.timezone);
  const toLocal = instantToLocal(to, e.timezone).date;
  const ex = new Set(e.exDates.map((d) => d.getTime()));
  const out: Occurrence[] = [];
  for (const day of ruleDates(local.date, r, toLocal)) {
    const start = e.allDay ? localToInstant(day, "00:00", e.timezone) : localToInstant(day, local.time, e.timezone);
    const end = new Date(start.getTime() + duration);
    if (ex.has(start.getTime())) continue;
    if (start >= to) break;
    if (end > from || start >= from) out.push({ start, end, recurring: true });
    if (out.length >= max) break;
  }
  return out;
}

/** Quantos dias um intervalo ocupa no fuso (eventos de vários dias). */
export function spanDays(start: Date, end: Date, timezone: string) {
  const a = instantToLocal(start, timezone).date;
  const b = instantToLocal(new Date(Math.max(start.getTime(), end.getTime() - 1)), timezone).date;
  return { first: a, last: b, days: diffDays(a, b) + 1 };
}
