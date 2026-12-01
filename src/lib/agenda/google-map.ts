/** Conversão entre o evento do Cortex e o recurso Event da Google Calendar API v3. */
import { addDays } from "@/lib/tz";
import { instantToLocal, localToInstant } from "./time";

export type GoogleDate = { date?: string; dateTime?: string; timeZone?: string };
export type GoogleEvent = {
  id?: string; etag?: string; status?: "confirmed" | "tentative" | "cancelled"; updated?: string;
  summary?: string; description?: string; location?: string;
  start?: GoogleDate; end?: GoogleDate; recurrence?: string[]; recurringEventId?: string; originalStartTime?: GoogleDate;
  reminders?: { useDefault: boolean; overrides?: { method: "popup" | "email"; minutes: number }[] };
  extendedProperties?: { private?: Record<string, string> };
};

export type LocalEventShape = {
  id: string; title: string; description: string | null; location: string | null;
  startAt: Date; endAt: Date | null; allDay: boolean; timezone: string; rrule: string | null; exDates: Date[]; reminderMinutes: number[];
};

const compact = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function toGoogle(e: LocalEventShape): GoogleEvent {
  const end = e.endAt ?? new Date(e.startAt.getTime() + (e.allDay ? 86_400_000 : 3_600_000));
  const g: GoogleEvent = {
    summary: e.title, description: e.description ?? "", location: e.location ?? "",
    reminders: { useDefault: false, overrides: e.reminderMinutes.slice(0, 5).map((m) => ({ method: "popup" as const, minutes: m })) },
    extendedProperties: { private: { cortexId: e.id } },
  };
  if (e.allDay) {
    const first = instantToLocal(e.startAt, e.timezone).date;
    const last = instantToLocal(new Date(end.getTime() - 1), e.timezone).date;
    g.start = { date: first }; g.end = { date: addDays(last < first ? first : last, 1) }; // no Google o fim do dia inteiro é exclusivo
  } else {
    g.start = { dateTime: e.startAt.toISOString(), timeZone: e.timezone }; g.end = { dateTime: end.toISOString(), timeZone: e.timezone };
  }
  if (e.rrule) {
    g.recurrence = [`RRULE:${e.rrule}`];
    if (e.exDates.length) g.recurrence.push(e.allDay ? `EXDATE;VALUE=DATE:${e.exDates.map((d) => instantToLocal(d, e.timezone).date.replaceAll("-", "")).join(",")}` : `EXDATE:${e.exDates.map(compact).join(",")}`);
  }
  return g;
}

export type FromGoogle = {
  title: string; description: string | null; location: string | null; startAt: Date; endAt: Date; allDay: boolean;
  rrule: string | null; reminderMinutes: number[] | null; cancelled: boolean; etag: string | null; updated: Date | null;
  recurringEventId: string | null; originalStart: Date | null; cortexId: string | null;
};

function parseGDate(d: GoogleDate | undefined, timezone: string): { at: Date; allDay: boolean } | null {
  if (!d) return null;
  if (d.dateTime) return { at: new Date(d.dateTime), allDay: false };
  if (d.date) return { at: localToInstant(d.date, "00:00", timezone), allDay: true };
  return null;
}

export function fromGoogle(g: GoogleEvent, timezone: string): FromGoogle | null {
  const cancelled = g.status === "cancelled";
  const s = parseGDate(g.start, timezone); const e = parseGDate(g.end, timezone);
  const orig = parseGDate(g.originalStartTime, timezone);
  if (!s && !cancelled) return null;
  const startAt = s?.at ?? orig?.at ?? new Date(0);
  const rule = g.recurrence?.find((r) => r.toUpperCase().startsWith("RRULE:"))?.slice(6) ?? null;
  return {
    title: (g.summary ?? "(sem título)").slice(0, 200), description: g.description || null, location: g.location ? g.location.slice(0, 200) : null,
    startAt, endAt: e?.at ?? new Date(startAt.getTime() + (s?.allDay ? 86_400_000 : 3_600_000)), allDay: s?.allDay ?? false,
    rrule: rule, reminderMinutes: g.reminders && !g.reminders.useDefault ? (g.reminders.overrides ?? []).map((o) => o.minutes) : null,
    cancelled, etag: g.etag ?? null, updated: g.updated ? new Date(g.updated) : null,
    recurringEventId: g.recurringEventId ?? null, originalStart: orig?.at ?? null, cortexId: g.extendedProperties?.private?.cortexId ?? null,
  };
}

/**
 * O que fazer quando o mesmo evento existe dos dois lados.
 * - etag igual: o Google não mudou; se há alteração local pendente, envia.
 * - etag diferente e alteração local pendente: vence a alteração mais recente.
 * - etag diferente sem pendência local: traz a versão do Google.
 */
export function syncDecision(local: { syncStatus: string; googleEtag: string | null; updatedAt: Date }, remote: { etag: string | null; updated: Date | null }): "push" | "pull" | "skip" {
  if (remote.etag && remote.etag === local.googleEtag) return local.syncStatus === "PENDING_PUSH" ? "push" : "skip";
  if (local.syncStatus === "PENDING_PUSH" && remote.updated && local.updatedAt > remote.updated) return "push";
  return "pull";
}
