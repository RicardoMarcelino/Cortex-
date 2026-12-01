import { tzOffsetMinutes } from "@/lib/tz";

/** Instante correspondente a "data + hora de parede" no fuso (ex.: 2026-12-01 09:30 em São Paulo). */
export function localToInstant(dateIso: string, time: string, timezone: string): Date {
  const [h, m] = (time || "00:00").split(":").map(Number);
  const wall = Date.parse(`${dateIso}T00:00:00Z`) + (h * 60 + m) * 60_000;
  // duas passagens resolvem a troca de horário de verão (quando houver)
  let at = new Date(wall - tzOffsetMinutes(timezone, new Date(wall)) * 60_000);
  at = new Date(wall - tzOffsetMinutes(timezone, at) * 60_000);
  return at;
}

/** Data e hora de parede de um instante no fuso. */
export function instantToLocal(at: Date, timezone: string): { date: string; time: string; weekday: number } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" }).formatToParts(at);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}`, weekday: wd };
}

/** Minutos desde a meia-noite local. */
export function minutesOfDay(at: Date, timezone: string) {
  const { time } = instantToLocal(at, timezone);
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Dia da semana (0 = domingo) de uma data "YYYY-MM-DD". */
export function weekdayOf(dateIso: string) {
  return new Date(`${dateIso}T12:00:00Z`).getUTCDay();
}

/** Segunda-feira da semana da data. */
export function weekStart(dateIso: string) {
  const wd = weekdayOf(dateIso);
  const d = new Date(`${dateIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((wd + 6) % 7));
  return d.toISOString().slice(0, 10);
}
