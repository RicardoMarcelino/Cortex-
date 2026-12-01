/** Utilitários de data no fuso do usuário. Datas de calendário são strings "YYYY-MM-DD". */

export function todayIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86_400_000);
}

export function monthStart(iso: string): string {
  return iso.slice(0, 7) + "-01";
}

export function addMonths(iso: string, n: number): string {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

/** Converte uma data @db.Date (meia-noite UTC) em "YYYY-MM-DD". */
export function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Diferença (minutos) entre o fuso e UTC num instante. São Paulo = -180. */
export function tzOffsetMinutes(timezone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/** Instante em que começa o dia `iso` no fuso informado. */
export function startOfDayIn(iso: string, timezone: string): Date {
  const guess = new Date(iso + "T00:00:00Z");
  return new Date(guess.getTime() - tzOffsetMinutes(timezone, guess) * 60_000);
}

/** Dia (YYYY-MM-DD) de um instante no fuso informado. */
export function dayOf(at: Date, timezone: string): string {
  return todayIn(timezone, at);
}
