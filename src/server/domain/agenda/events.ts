import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { record } from "@/server/domain/finance/common";
import { expandEvent } from "@/lib/agenda/rrule";

export class AgendaError extends Error {}

export type EventInput = {
  title: string; description: string | null; location: string | null;
  startAt: Date; endAt: Date | null; allDay: boolean; rrule: string | null; reminderMinutes: number[];
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; context: "PERSONAL" | "PROFESSIONAL"; isImportantDate: boolean; projectId: string | null;
};

type Tx = Prisma.TransactionClient;

/** Agenda do Google onde os eventos novos são gravados (a principal conectada, com sincronização ligada). */
export async function writableConnection(userId: string) {
  return db.calendarConnection.findFirst({ where: { userId, isPrimary: true, syncEnabled: true, integration: { status: "active" } }, select: { id: true } });
}

async function checkInput(tx: Tx, userId: string, i: EventInput) {
  if (!i.title.trim()) throw new AgendaError("Informe o título.");
  if (i.endAt && i.endAt < i.startAt) throw new AgendaError("O fim precisa ser depois do início.");
  if (i.endAt && i.endAt.getTime() - i.startAt.getTime() > 60 * 86_400_000) throw new AgendaError("Um evento pode durar no máximo 60 dias.");
  if (i.projectId && !(await tx.project.findFirst({ where: { id: i.projectId, userId, deletedAt: null }, select: { id: true } }))) throw new AgendaError("Projeto não encontrado.");
}

const fields = (i: EventInput, timezone: string) => ({
  title: i.title.trim().slice(0, 200), description: i.description, location: i.location, startAt: i.startAt, endAt: i.endAt, allDay: i.allDay, timezone,
  rrule: i.rrule, reminderMinutes: [...new Set(i.reminderMinutes)].filter((m) => m >= 0 && m <= 40320).slice(0, 5), priority: i.priority, context: i.context,
  isImportantDate: i.isImportantDate, projectId: i.projectId,
});

export async function createEvent(userId: string, timezone: string, i: EventInput) {
  const conn = await writableConnection(userId);
  return db.$transaction(async (tx) => {
    await checkInput(tx, userId, i);
    const ev = await tx.event.create({ data: { userId, ...fields(i, timezone), calendarConnectionId: conn?.id ?? null, syncStatus: conn ? "PENDING_PUSH" : "LOCAL_ONLY" } });
    await record(tx, userId, "event.created", "Event", ev.id, { title: ev.title, startAt: ev.startAt.toISOString(), rrule: ev.rrule });
    return ev;
  });
}

async function owned(tx: Tx, userId: string, id: string) {
  const ev = await tx.event.findFirst({ where: { id, userId, deletedAt: null } });
  if (!ev) throw new AgendaError("Evento não encontrado.");
  return ev;
}

const pending = (ev: { calendarConnectionId: string | null }) => (ev.calendarConnectionId ? "PENDING_PUSH" as const : "LOCAL_ONLY" as const);

/**
 * Edita um evento. Em série repetida, `scope: "this"` separa só aquela ocorrência:
 * a série ganha uma exceção (EXDATE) e nasce um evento avulso com as mudanças.
 */
export async function updateEvent(userId: string, timezone: string, id: string, i: EventInput, scope: "series" | "this", occurrenceStart: Date | null) {
  return db.$transaction(async (tx) => {
    await checkInput(tx, userId, i);
    const ev = await owned(tx, userId, id);
    if (ev.rrule && scope === "this") {
      if (!occurrenceStart) throw new AgendaError("Ocorrência não informada.");
      await tx.event.update({ where: { id: ev.id }, data: { exDates: { push: occurrenceStart }, syncStatus: pending(ev) } });
      const single = await tx.event.create({ data: { userId, ...fields({ ...i, rrule: null }, timezone), recurrenceParentId: ev.id, calendarConnectionId: ev.calendarConnectionId, syncStatus: pending(ev) } });
      await record(tx, userId, "event.occurrence_changed", "Event", ev.id, { occurrence: occurrenceStart.toISOString(), newEventId: single.id });
      return single;
    }
    // série inteira: se só mudou o horário, as exceções antigas deixam de bater e são descartadas
    const keepEx = ev.startAt.getTime() === i.startAt.getTime() && ev.rrule === i.rrule;
    const up = await tx.event.update({ where: { id: ev.id }, data: { ...fields(i, timezone), exDates: keepEx && i.rrule ? ev.exDates : [], syncStatus: pending(ev) } });
    await record(tx, userId, "event.updated", "Event", ev.id, { title: up.title, startAt: up.startAt.toISOString() }, { title: ev.title, startAt: ev.startAt.toISOString() });
    return up;
  });
}

/** Exclusão: uma ocorrência (vira exceção da série) ou o evento/série inteira (lixeira; no Google, removido no próximo envio). */
export async function deleteEvent(userId: string, id: string, scope: "series" | "this", occurrenceStart: Date | null) {
  return db.$transaction(async (tx) => {
    const ev = await owned(tx, userId, id);
    if (ev.rrule && scope === "this") {
      if (!occurrenceStart) throw new AgendaError("Ocorrência não informada.");
      await tx.event.update({ where: { id: ev.id }, data: { exDates: { push: occurrenceStart }, syncStatus: pending(ev) } });
      await record(tx, userId, "event.occurrence_deleted", "Event", ev.id, { occurrence: occurrenceStart.toISOString() });
      return;
    }
    const now = new Date();
    const ids = [ev.id, ...(await tx.event.findMany({ where: { userId, recurrenceParentId: ev.id, deletedAt: null }, select: { id: true } })).map((x) => x.id)];
    for (const eid of ids) {
      const cur = await tx.event.findUniqueOrThrow({ where: { id: eid } });
      await tx.event.update({ where: { id: eid }, data: { deletedAt: now, syncStatus: cur.googleEventId ? "PENDING_PUSH" : cur.syncStatus } });
    }
    await record(tx, userId, "event.deleted", "Event", ev.id, { title: ev.title, removed: ids.length });
  });
}

export type EventOccurrence = {
  id: string; title: string; start: Date; end: Date; allDay: boolean; recurring: boolean; location: string | null; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; context: "PERSONAL" | "PROFESSIONAL";
  isImportantDate: boolean; isDemo: boolean; syncStatus: string; project: { name: string; slug: string; color: string } | null; color: string | null;
};

/** Ocorrências reais (com repetições expandidas) que tocam a janela [from, to). */
export async function occurrences(userId: string, from: Date, to: Date): Promise<EventOccurrence[]> {
  const evs = await db.event.findMany({
    where: { userId, deletedAt: null, startAt: { lt: to }, OR: [{ rrule: { not: null } }, { endAt: { gte: from } }, { endAt: null, startAt: { gte: new Date(from.getTime() - 86_400_000) } }] },
    include: { project: { select: { name: true, slug: true, color: true } } },
  });
  const out: EventOccurrence[] = [];
  for (const e of evs) {
    for (const o of expandEvent(e, from, to)) {
      out.push({ id: e.id, title: e.title, start: o.start, end: o.end, allDay: e.allDay, recurring: o.recurring, location: e.location, priority: e.priority, context: e.context, isImportantDate: e.isImportantDate, isDemo: e.isDemo, syncStatus: e.syncStatus, project: e.project, color: e.color });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
