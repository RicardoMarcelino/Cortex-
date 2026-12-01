"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/(app)/actions";
import { currentUser } from "@/server/session-user";
import { db } from "@/server/db";
import { AgendaError, createEvent, deleteEvent, updateEvent, writableConnection, type EventInput } from "@/server/domain/agenda/events";
import { syncUser } from "@/server/domain/agenda/sync";
import { revokeToken } from "@/server/integrations/google";
import { decrypt } from "@/server/crypto";
import { buildRRule, type Freq } from "@/lib/agenda/rrule";
import { localToInstant } from "@/lib/agenda/time";
import { addDays } from "@/lib/tz";

const refresh = () => revalidatePath("/", "layout");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Horário inválido.");

const schema = z.object({
  title: z.string().trim().min(1, "Informe o título.").max(200),
  date, endDate: date, allDay: z.boolean(),
  startTime: time.or(z.literal("")), endTime: time.or(z.literal("")),
  location: z.string().trim().max(200).transform((v) => v || null),
  description: z.string().trim().max(5000).transform((v) => v || null),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]), context: z.enum(["PERSONAL", "PROFESSIONAL"]),
  isImportantDate: z.boolean(), projectId: z.string().cuid().nullable(),
  freq: z.enum(["NONE", "DAILY", "WEEKDAYS", "WEEKLY", "MONTHLY", "YEARLY"]),
  interval: z.coerce.number().int().min(1).max(99), byDay: z.array(z.coerce.number().int().min(0).max(6)),
  ends: z.enum(["NEVER", "UNTIL", "COUNT"]), until: date.or(z.literal("")), count: z.coerce.number().int().min(1).max(999).catch(10),
  reminders: z.array(z.coerce.number().int().min(0).max(40320)).max(5),
});

/** Converte o formulário (datas e horas de parede no fuso do usuário) em instantes e regra de repetição. */
function parseForm(f: FormData, timezone: string): EventInput {
  const d = schema.parse({
    title: f.get("title") ?? "", date: f.get("date"), endDate: f.get("endDate") || f.get("date"), allDay: f.get("allDay") === "on",
    startTime: f.get("startTime") ?? "", endTime: f.get("endTime") ?? "", location: f.get("location") ?? "", description: f.get("description") ?? "",
    priority: f.get("priority") ?? "MEDIUM", context: f.get("context") ?? "PERSONAL", isImportantDate: f.get("important") === "on",
    projectId: String(f.get("projectId") ?? "") || null, freq: f.get("freq") ?? "NONE", interval: f.get("interval") || 1,
    byDay: f.getAll("byDay"), ends: f.get("ends") ?? "NEVER", until: f.get("until") ?? "", count: f.get("count") ?? 10, reminders: f.getAll("reminder"),
  });
  if (!d.allDay && !d.startTime) throw new AgendaError("Informe o horário de início ou marque dia inteiro.");
  const startAt = d.allDay ? localToInstant(d.date, "00:00", timezone) : localToInstant(d.date, d.startTime, timezone);
  let endAt: Date | null = d.allDay ? localToInstant(addDays(d.endDate < d.date ? d.date : d.endDate, 1), "00:00", timezone) : d.endTime ? localToInstant(d.endDate, d.endTime, timezone) : new Date(startAt.getTime() + 3_600_000);
  if (!d.allDay && endAt <= startAt && d.endDate === d.date && d.endTime) endAt = null; // validado adiante com mensagem clara
  let rrule: string | null = null;
  if (d.freq !== "NONE") {
    const freq: Freq = d.freq === "WEEKDAYS" ? "WEEKLY" : d.freq;
    if (d.ends === "UNTIL" && d.until && d.until < d.date) throw new AgendaError("A repetição precisa terminar depois do primeiro dia.");
    rrule = buildRRule({ freq, interval: d.freq === "WEEKDAYS" ? 1 : d.interval, byDay: d.freq === "WEEKDAYS" ? [1, 2, 3, 4, 5] : d.freq === "WEEKLY" ? d.byDay : [], count: d.ends === "COUNT" ? d.count : null, until: d.ends === "UNTIL" && d.until ? d.until : null });
  }
  if (endAt === null) throw new AgendaError("O fim precisa ser depois do início.");
  return { title: d.title, description: d.description, location: d.location, startAt, endAt, allDay: d.allDay, rrule, reminderMinutes: d.reminders, priority: d.priority, context: d.context, isImportantDate: d.isImportantDate, projectId: d.projectId };
}

/** Envia ao Google logo depois de gravar. Se falhar, o evento fica "aguardando envio" e vai na próxima sincronização. */
async function pushNow(userId: string) {
  await syncUser(userId).catch((e) => console.error("[cortex] sync", e));
}

export async function saveEventAction(_: FormState, f: FormData): Promise<FormState> {
  let target = "";
  try {
    const { userId, timezone } = await currentUser();
    const input = parseForm(f, timezone);
    const id = String(f.get("id") ?? "");
    if (id) {
      const scope = f.get("scope") === "this" ? "this" : "series";
      const occ = Number(f.get("occurrence") ?? 0);
      await updateEvent(userId, timezone, id, input, scope, occ ? new Date(occ) : null);
    } else {
      await createEvent(userId, timezone, input);
    }
    await pushNow(userId);
    refresh();
    target = `/agenda?v=semana&d=${String(f.get("date"))}`;
  } catch (e) {
    if (e instanceof AgendaError) return { ok: false, error: e.message, at: Date.now() };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Dados inválidos.", at: Date.now() };
    console.error("[cortex] agenda", e);
    return { ok: false, error: "Não foi possível salvar agora. Tente novamente.", at: Date.now() };
  }
  redirect(target);
}

export async function deleteEventAction(f: FormData) {
  const { userId } = await currentUser();
  const occ = Number(f.get("occurrence") ?? 0);
  await deleteEvent(userId, String(f.get("id")), f.get("scope") === "this" ? "this" : "series", occ ? new Date(occ) : null).catch(() => undefined);
  await pushNow(userId);
  refresh();
  redirect(`/agenda${f.get("back") ? `?${String(f.get("back"))}` : ""}`);
}

export async function syncNowAction(): Promise<FormState> {
  const { userId } = await currentUser();
  const results = await syncUser(userId);
  refresh();
  if (!results.length) return { ok: false, error: "Nenhuma agenda do Google conectada.", at: Date.now() };
  const err = results.find((r) => r.error);
  if (err) return { ok: false, error: `Sincronização incompleta: ${err.error}`, at: Date.now() };
  const s = results.reduce((a, r) => ({ in: a.in + r.created + r.pulled + r.removed, out: a.out + r.pushed }), { in: 0, out: 0 });
  return { ok: true, message: `Sincronizado: ${s.in} mudança(s) recebida(s), ${s.out} enviada(s).`, at: Date.now() };
}

export async function toggleCalendarAction(f: FormData) {
  const { userId } = await currentUser();
  await db.calendarConnection.updateMany({ where: { id: String(f.get("id")), userId, isPrimary: false }, data: { syncEnabled: f.get("on") === "1" } });
  if (f.get("on") === "1") await pushNow(userId);
  refresh();
}

/** Envia ao Google os eventos que já existiam só no Cortex (de hoje em diante). Pede confirmação na tela. */
export async function pushExistingAction(f: FormData) {
  const { userId } = await currentUser();
  const conn = await writableConnection(userId);
  if (!conn) return;
  const since = new Date(Number(f.get("since")));
  await db.event.updateMany({ where: { userId, deletedAt: null, calendarConnectionId: null, googleEventId: null, isDemo: false, OR: [{ startAt: { gte: since } }, { rrule: { not: null } }] }, data: { calendarConnectionId: conn.id, syncStatus: "PENDING_PUSH" } });
  await db.auditLog.create({ data: { userId, actor: "USER", action: "calendar.push_existing", entityType: "CalendarConnection", entityId: conn.id } });
  await pushNow(userId);
  refresh();
}

/**
 * Desconecta o Google: revoga o acesso na conta Google e apaga os tokens.
 * Os eventos continuam no Cortex como cópia local (nada é apagado do Google).
 */
export async function disconnectGoogleAction(f: FormData) {
  const { userId } = await currentUser();
  const it = await db.integration.findFirst({ where: { id: String(f.get("id")), userId, provider: "GOOGLE_CALENDAR" } });
  if (!it) return;
  if (it.refreshTokenEnc) await revokeToken(decrypt(it.refreshTokenEnc)).catch(() => undefined);
  await db.$transaction(async (tx) => {
    const conns = await tx.calendarConnection.findMany({ where: { integrationId: it.id }, select: { id: true } });
    await tx.event.updateMany({ where: { userId, calendarConnectionId: { in: conns.map((c) => c.id) } }, data: { calendarConnectionId: null, googleEventId: null, googleEtag: null, syncStatus: "LOCAL_ONLY" } });
    await tx.integration.delete({ where: { id: it.id } });
    await tx.auditLog.create({ data: { userId, actor: "USER", action: "integration.google_calendar.disconnected", entityType: "Integration", entityId: it.id } });
  });
  refresh();
}
