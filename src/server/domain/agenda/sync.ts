import "server-only";
import { db } from "@/server/db";
import { accessTokenFor, google, GoogleError } from "@/server/integrations/google";
import { fromGoogle, syncDecision, toGoogle, type FromGoogle, type GoogleEvent } from "@/lib/agenda/google-map";

export type SyncResult = { pulled: number; created: number; removed: number; pushed: number; failed: number; error: string | null };

const MAX_PAGES = 20;
const DAY = 86_400_000;

function localPatch(p: FromGoogle) {
  return {
    title: p.title, description: p.description, location: p.location, startAt: p.startAt, endAt: p.endAt, allDay: p.allDay,
    ...(p.reminderMinutes ? { reminderMinutes: p.reminderMinutes.slice(0, 5) } : {}), googleEtag: p.etag, syncStatus: "SYNCED" as const,
  };
}

/**
 * Sincroniza uma agenda do Google nos dois sentidos.
 * 1) Traz as mudanças do Google (incremental com syncToken; completo na primeira vez ou se o token expirar).
 * 2) Envia o que mudou no Cortex (criações, edições e exclusões pendentes).
 * Um lock no banco impede duas sincronizações da mesma agenda ao mesmo tempo.
 */
export async function syncConnection(connectionId: string): Promise<SyncResult> {
  const r: SyncResult = { pulled: 0, created: 0, removed: 0, pushed: 0, failed: 0, error: null };
  const conn = await db.calendarConnection.findUniqueOrThrow({ where: { id: connectionId }, include: { integration: true, user: { select: { timezone: true } } } });
  if (!conn.syncEnabled || conn.integration.status !== "active") return { ...r, error: "Sincronização desligada ou conexão inativa." };

  return db.$transaction(async (lockTx) => {
    const [{ locked }] = await lockTx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${"cal:" + conn.id})) AS locked`;
    if (!locked) return { ...r, error: "Já existe uma sincronização desta agenda em andamento." };
    const tz = conn.user.timezone; const userId = conn.userId;
    try {
      const token = await accessTokenFor(conn.integrationId);

      // ---------- 1. receber do Google
      let syncToken = conn.syncToken; let pageToken: string | undefined; let next: string | undefined; let pages = 0;
      const items: GoogleEvent[] = [];
      for (;;) {
        try {
          const page = await google.listEvents(token, conn.googleCalendarId, syncToken ? { syncToken, pageToken } : { timeMin: new Date(Date.now() - 60 * DAY).toISOString(), timeMax: new Date(Date.now() + 365 * DAY).toISOString(), pageToken });
          items.push(...page.items); next = page.nextSyncToken ?? next; pageToken = page.nextPageToken;
        } catch (e) {
          if (e instanceof GoogleError && e.status === 410 && syncToken) { syncToken = null; pageToken = undefined; items.length = 0; continue; } // token velho: refaz completo
          throw e;
        }
        if (!pageToken || ++pages >= MAX_PAGES) break;
      }

      for (const g of items) {
        const p = g.id ? fromGoogle(g, tz) : null;
        if (!p || !g.id) continue;
        if (p.recurringEventId) {
          const master = await db.event.findFirst({ where: { calendarConnectionId: conn.id, googleEventId: p.recurringEventId, rrule: { not: null } } });
          if (master) {
            // série criada no Cortex: o Cortex expande sozinho; só um cancelamento no Google vira exceção aqui
            if (p.cancelled && p.originalStart && !master.exDates.some((d) => d.getTime() === p.originalStart!.getTime())) {
              await db.event.update({ where: { id: master.id }, data: { exDates: { push: p.originalStart } } }); r.removed++;
            }
            continue;
          }
        }
        const local = await db.event.findFirst({ where: { calendarConnectionId: conn.id, googleEventId: g.id } });
        if (local) {
          if (p.cancelled) { if (!local.deletedAt) { await db.event.update({ where: { id: local.id }, data: { deletedAt: new Date(), syncStatus: "SYNCED", googleEtag: p.etag } }); r.removed++; } continue; }
          if (local.deletedAt) continue; // apagado aqui; o envio abaixo remove no Google
          if (syncDecision(local, p) === "pull") { await db.event.update({ where: { id: local.id }, data: localPatch(p) }); r.pulled++; }
          continue;
        }
        if (p.cancelled) continue;
        // criado no Cortex mas o id do Google não chegou a ser salvo (queda no meio): religa pelo cortexId
        const mine = p.cortexId ? await db.event.findFirst({ where: { id: p.cortexId, userId, googleEventId: null } }) : null;
        if (mine) { await db.event.update({ where: { id: mine.id }, data: { googleEventId: g.id, calendarConnectionId: conn.id, googleEtag: p.etag, syncStatus: mine.syncStatus === "PENDING_PUSH" ? "PENDING_PUSH" : "SYNCED" } }); continue; }
        await db.event.create({ data: { userId, timezone: tz, calendarConnectionId: conn.id, googleEventId: g.id, ...localPatch(p), reminderMinutes: p.reminderMinutes?.slice(0, 5) ?? [30], rrule: null } });
        r.created++;
      }
      await db.calendarConnection.update({ where: { id: conn.id }, data: { syncToken: next ?? syncToken, lastSyncedAt: new Date() } });

      // ---------- 2. enviar ao Google
      const outbox = await db.event.findMany({ where: { calendarConnectionId: conn.id, syncStatus: "PENDING_PUSH" }, orderBy: { updatedAt: "asc" }, take: 200 });
      for (const ev of outbox) {
        try {
          if (ev.deletedAt) {
            if (ev.googleEventId) await google.deleteEvent(token, conn.googleCalendarId, ev.googleEventId).catch((e) => { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; });
            await db.event.update({ where: { id: ev.id }, data: { syncStatus: "SYNCED" } });
          } else if (!ev.googleEventId) {
            const g = await google.insertEvent(token, conn.googleCalendarId, toGoogle(ev));
            await db.event.update({ where: { id: ev.id }, data: { googleEventId: g.id, googleEtag: g.etag ?? null, syncStatus: "SYNCED" } });
          } else {
            let g: GoogleEvent;
            try { g = await google.patchEvent(token, conn.googleCalendarId, ev.googleEventId, toGoogle(ev), ev.googleEtag); }
            catch (e) {
              if (e instanceof GoogleError && (e.status === 404 || e.status === 410)) { g = await google.insertEvent(token, conn.googleCalendarId, toGoogle(ev)); } // apagado lá, editado aqui: recria
              else if (e instanceof GoogleError && e.status === 412) {
                const remote = fromGoogle(await google.getEvent(token, conn.googleCalendarId, ev.googleEventId), tz)!;
                if (syncDecision(ev, remote) === "pull") { await db.event.update({ where: { id: ev.id }, data: localPatch(remote) }); r.pulled++; continue; }
                g = await google.patchEvent(token, conn.googleCalendarId, ev.googleEventId, toGoogle(ev));
              } else throw e;
            }
            await db.event.update({ where: { id: ev.id }, data: { googleEventId: g.id, googleEtag: g.etag ?? null, syncStatus: "SYNCED" } });
          }
          r.pushed++;
        } catch (e) {
          r.failed++;
          r.error = e instanceof Error ? e.message : "Falha ao enviar evento.";
        }
      }
      await db.integration.update({ where: { id: conn.integrationId }, data: { lastError: r.error } });
      await db.auditLog.create({ data: { userId, actor: "INTEGRATION", action: "calendar.synced", entityType: "CalendarConnection", entityId: conn.id, after: { ...r } } });
      return r;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Falha na sincronização.";
      await db.integration.update({ where: { id: conn.integrationId }, data: { lastError: msg } }).catch(() => undefined);
      return { ...r, error: msg };
    }
  }, { timeout: 120_000, maxWait: 10_000 });
}

/** Sincroniza todas as agendas ligadas de um usuário. */
export async function syncUser(userId: string) {
  const conns = await db.calendarConnection.findMany({ where: { userId, syncEnabled: true, integration: { status: "active" } }, select: { id: true } });
  const results: SyncResult[] = [];
  for (const c of conns) results.push(await syncConnection(c.id));
  return results;
}

/** Usado pelo agendamento (cron): todas as agendas de todos os usuários, uma por vez. */
export async function syncAll() {
  const conns = await db.calendarConnection.findMany({ where: { syncEnabled: true, integration: { status: "active" } }, select: { id: true }, orderBy: { lastSyncedAt: { sort: "asc", nulls: "first" } }, take: 100 });
  let ok = 0, failed = 0;
  for (const c of conns) { const r = await syncConnection(c.id); if (r.error) failed++; else ok++; }
  return { calendars: conns.length, ok, failed };
}
