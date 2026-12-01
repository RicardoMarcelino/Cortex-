import "server-only";
import type { EventDefaults } from "@/components/agenda/event-form";
import { parseRRule } from "@/lib/agenda/rrule";
import { instantToLocal } from "@/lib/agenda/time";
import { addDays } from "@/lib/tz";

export function newDefaults(date: string, hour: string | null): EventDefaults {
  const h = hour && /^\d{2}$/.test(hour) ? Number(hour) : 9;
  const hh = (n: number) => `${String(Math.min(23, n)).padStart(2, "0")}:00`;
  return { title: "", date, endDate: date, startTime: hh(h), endTime: hh(h + 1), allDay: false, location: "", description: "", priority: "MEDIUM", context: "PERSONAL", important: false, projectId: "", freq: "NONE", interval: 1, byDay: [], ends: "NEVER", until: "", count: 10, reminders: [30] };
}

/** Valores do formulário para um evento existente (ou para a ocorrência escolhida de uma série). */
export function editDefaults(e: { id: string; title: string; description: string | null; location: string | null; startAt: Date; endAt: Date | null; allDay: boolean; rrule: string | null; reminderMinutes: number[]; priority: string; context: string; isImportantDate: boolean; projectId: string | null; timezone: string }, occurrenceStart: Date | null): EventDefaults {
  const dur = (e.endAt ?? e.startAt).getTime() - e.startAt.getTime();
  const start = occurrenceStart ?? e.startAt; const end = new Date(start.getTime() + dur);
  const s = instantToLocal(start, e.timezone); const en = instantToLocal(e.allDay ? new Date(end.getTime() - 1) : end, e.timezone);
  const r = parseRRule(e.rrule);
  const weekdays = r?.freq === "WEEKLY" && r.interval === 1 && r.byDay.join() === "1,2,3,4,5";
  return {
    id: e.id, title: e.title, date: s.date, endDate: e.allDay ? (en.date < s.date ? s.date : en.date) : en.date, startTime: s.time, endTime: en.time, allDay: e.allDay,
    location: e.location ?? "", description: e.description ?? "", priority: e.priority, context: e.context, important: e.isImportantDate, projectId: e.projectId ?? "",
    freq: !r ? "NONE" : weekdays ? "WEEKDAYS" : r.freq, interval: r?.interval ?? 1, byDay: r?.byDay ?? [], ends: r?.count ? "COUNT" : r?.until ? "UNTIL" : "NEVER",
    until: r?.until ?? addDays(s.date, 90), count: r?.count ?? 10, reminders: e.reminderMinutes,
  };
}
