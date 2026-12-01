// Agenda + sincronização com o Google (contra o simulador local), num banco de TESTE:
//   DATABASE_URL=... npx tsx --conditions=react-server tests/agenda.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startFakeGoogle, fakeGoogleEnv } from "./fake-google";

process.env.INTEGRATIONS_ENCRYPTION_KEY ||= randomBytes(32).toString("base64");
process.env.AUTH_GOOGLE_ID ||= "test-client"; process.env.AUTH_GOOGLE_SECRET ||= "test-secret";

let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }
const TZ = "America/Sao_Paulo"; const TODAY = "2026-11-30";

async function main() {
  const fake = await startFakeGoogle(); fakeGoogleEnv(fake.url);
  const { db } = await import("../src/server/db");
  const { provisionUserWorkspace } = await import("../src/server/seed/initial-workspace");
  const { createEvent, updateEvent, deleteEvent, occurrences } = await import("../src/server/domain/agenda/events");
  const { agendaFeed, agendaInsights } = await import("../src/server/domain/agenda/feed");
  const { syncConnection } = await import("../src/server/domain/agenda/sync");
  const { completeConnection } = await import("../src/server/integrations/google-connect");
  const { decrypt } = await import("../src/server/crypto");
  const { localToInstant, instantToLocal } = await import("../src/lib/agenda/time");
  const at = (d: string, h: string) => localToInstant(d, h, TZ);
  const base = (o: Record<string, unknown>) => ({ title: "x", description: null, location: null, startAt: at(TODAY, "09:00"), endAt: at(TODAY, "10:00"), allDay: false, rrule: null, reminderMinutes: [30], priority: "MEDIUM", context: "PERSONAL", isImportantDate: false, projectId: null, ...o }) as Parameters<typeof createEvent>[2];

  const u = await db.user.create({ data: { email: `ag-${Date.now()}@teste.dev`, timezone: TZ } });
  const intruder = await db.user.create({ data: { email: `agx-${Date.now()}@teste.dev`, timezone: TZ } });
  await db.$transaction((tx) => provisionUserWorkspace(tx, u.id));
  const proj = await db.project.findFirstOrThrow({ where: { userId: u.id, slug: "nutridiet" } });
  const theirProj = await db.project.create({ data: { userId: intruder.id, name: "Alheio", slug: "alheio" } });

  await t("evento local: valida fim antes do início e projeto de outro usuário", async () => {
    await assert.rejects(createEvent(u.id, TZ, base({ endAt: at(TODAY, "08:00") })), /fim precisa/);
    await assert.rejects(createEvent(u.id, TZ, base({ projectId: theirProj.id })), /Projeto não encontrado/);
  });

  let weekly = "";
  await t("série semanal (seg, qua) expande no horário certo e respeita exclusão de uma ocorrência", async () => {
    const ev = await createEvent(u.id, TZ, base({ title: "Reunião de equipe", rrule: "FREQ=WEEKLY;BYDAY=MO,WE", projectId: proj.id }));
    weekly = ev.id;
    assert.equal(ev.syncStatus, "LOCAL_ONLY");
    await deleteEvent(u.id, ev.id, "this", at("2026-12-02", "09:00"));
    const occ = await occurrences(u.id, at("2026-11-30", "00:00"), at("2026-12-08", "00:00"));
    assert.deepEqual(occ.filter((o) => o.id === ev.id).map((o) => instantToLocal(o.start, TZ).date), ["2026-11-30", "2026-12-07"]);
  });

  await t("editar só uma ocorrência cria evento avulso e exceção na série", async () => {
    const single = await updateEvent(u.id, TZ, weekly, base({ title: "Reunião (adiada)", startAt: at("2026-12-07", "14:00"), endAt: at("2026-12-07", "15:00") }), "this", at("2026-12-07", "09:00"));
    const occ = await occurrences(u.id, at("2026-12-07", "00:00"), at("2026-12-08", "00:00"));
    assert.deepEqual(occ.map((o) => `${o.title}@${instantToLocal(o.start, TZ).time}`), ["Reunião (adiada)@14:00"]);
    assert.equal(single.recurrenceParentId, weekly);
  });

  await t("outro usuário não edita nem apaga o evento", async () => {
    await assert.rejects(updateEvent(intruder.id, TZ, weekly, base({}), "series", null), /não encontrado/);
    await assert.rejects(deleteEvent(intruder.id, weekly, "series", null), /não encontrado/);
    assert.equal((await occurrences(intruder.id, at("2026-11-01", "00:00"), at("2027-01-01", "00:00"))).length, 0);
  });

  await t("linha do tempo cruza eventos com contas, faturas, tarefas e marcos", async () => {
    const acc = await db.financialAccount.create({ data: { userId: u.id, name: "Conta", openingBalance: "100.00", openingDate: new Date("2026-11-01") } });
    await db.bill.create({ data: { userId: u.id, description: "Aluguel", amount: "1800.00", dueDate: new Date("2026-12-01"), accountId: acc.id } });
    const card = await db.creditCard.create({ data: { userId: u.id, name: "Nubank", closingDay: 5, dueDay: 12 } });
    await db.cardInvoice.create({ data: { userId: u.id, creditCardId: card.id, referenceMonth: new Date("2026-12-01"), closingDate: new Date("2026-12-05"), dueDate: new Date("2026-12-03"), totalAmount: "400.00" } });
    await db.task.create({ data: { userId: u.id, projectId: proj.id, title: "Entregar protótipo", dueDate: new Date("2026-12-02"), priority: "HIGH" } });
    await db.milestone.create({ data: { userId: u.id, projectId: proj.id, name: "MVP no ar", dueDate: new Date("2026-12-04") } });
    for (const h of ["10:00", "11:00", "15:00"]) await createEvent(u.id, TZ, base({ title: `Visita ${h}`, startAt: at("2026-12-01", h), endAt: at("2026-12-01", h.replace(":00", ":45")) }));
    await createEvent(u.id, TZ, base({ title: "Choque", startAt: at("2026-12-01", "10:30"), endAt: at("2026-12-01", "11:30") }));
    const feed = await agendaFeed(u.id, TZ, "2026-11-30", "2026-12-06", TODAY);
    const kinds = new Set(feed.map((f) => f.kind));
    for (const k of ["event", "bill", "invoice", "task", "milestone"]) assert.ok(kinds.has(k as never), `faltou ${k}`);
    assert.equal(feed.find((f) => f.kind === "invoice")?.amount, 400);
    const ins = await agendaInsights(u.id, feed, TODAY);
    assert.ok(ins.some((i) => i.text.startsWith("Conflito de horário")), "conflito");
    assert.ok(ins.some((i) => i.text.startsWith("Dia cheio")), "dia cheio");
    assert.ok(ins.some((i) => i.text.includes("passam do saldo disponível")), "saldo não cobre");
  });

  // --------------------------------------------------- Google
  let connId = "";
  await t("conexão com o Google: tokens cifrados, agenda principal ligada e as outras desligadas", async () => {
    const it = await completeConnection(u.id, "fake-code", "verifier-xyz", "http://localhost:3000");
    assert.ok(it.accessTokenEnc && !it.accessTokenEnc.includes("at-"), "token não pode ficar em texto puro");
    assert.equal(decrypt(it.refreshTokenEnc!), "rt-1");
    const conns = await db.calendarConnection.findMany({ where: { userId: u.id }, orderBy: { name: "asc" } });
    assert.deepEqual(conns.map((c) => [c.name, c.isPrimary, c.syncEnabled]), [["Feriados no Brasil", false, false], ["Ricardo", true, true]]);
    connId = conns.find((c) => c.isPrimary)!.id;
  });

  await t("evento criado depois da conexão é enviado ao Google com lembretes", async () => {
    const ev = await createEvent(u.id, TZ, base({ title: "Dentista", startAt: at("2026-12-10", "16:00"), endAt: at("2026-12-10", "17:00"), reminderMinutes: [60, 15] }));
    assert.equal(ev.syncStatus, "PENDING_PUSH");
    const r = await syncConnection(connId);
    assert.equal(r.error, null); assert.ok(r.pushed >= 1);
    const local = await db.event.findUniqueOrThrow({ where: { id: ev.id } });
    assert.equal(local.syncStatus, "SYNCED"); assert.ok(local.googleEventId);
    const remote = fake.calendars.get("ricardo@teste.dev")!.get(local.googleEventId!)!;
    assert.equal(remote.summary, "Dentista");
    assert.deepEqual((remote.reminders as { overrides: unknown[] }).overrides, [{ method: "popup", minutes: 60 }, { method: "popup", minutes: 15 }]);
  });

  await t("evento criado no Google aparece no Cortex; edição no Google é recebida", async () => {
    const g = fake.remoteCreate("ricardo@teste.dev", { summary: "Almoço com cliente", start: { dateTime: "2026-12-11T15:00:00Z" }, end: { dateTime: "2026-12-11T16:30:00Z" } });
    let r = await syncConnection(connId);
    assert.equal(r.created, 1);
    const local = await db.event.findFirstOrThrow({ where: { googleEventId: g.id } });
    assert.equal(instantToLocal(local.startAt, TZ).time, "12:00");
    fake.remoteEdit("ricardo@teste.dev", g.id, { summary: "Almoço com cliente (confirmado)" });
    r = await syncConnection(connId);
    assert.equal(r.pulled, 1);
    assert.equal((await db.event.findUniqueOrThrow({ where: { id: local.id } })).title, "Almoço com cliente (confirmado)");
  });

  await t("edição no Cortex vai para o Google; conflito: vence a alteração mais recente", async () => {
    const ev = await db.event.findFirstOrThrow({ where: { userId: u.id, title: "Dentista" } });
    await updateEvent(u.id, TZ, ev.id, base({ title: "Dentista (retorno)", startAt: ev.startAt, endAt: ev.endAt }), "series", null);
    let r = await syncConnection(connId);
    assert.equal(fake.calendars.get("ricardo@teste.dev")!.get(ev.googleEventId!)!.summary, "Dentista (retorno)");
    // o Google muda primeiro e depois o Cortex muda: o Cortex (mais recente) vence
    fake.remoteEdit("ricardo@teste.dev", ev.googleEventId!, { summary: "editado no celular" });
    await new Promise((s) => setTimeout(s, 20));
    await updateEvent(u.id, TZ, ev.id, base({ title: "Dentista (final)", startAt: ev.startAt, endAt: ev.endAt }), "series", null);
    r = await syncConnection(connId);
    assert.equal(r.error, null);
    assert.equal(fake.calendars.get("ricardo@teste.dev")!.get(ev.googleEventId!)!.summary, "Dentista (final)");
    assert.equal((await db.event.findUniqueOrThrow({ where: { id: ev.id } })).title, "Dentista (final)");
  });

  await t("exclusões nos dois sentidos", async () => {
    const ev = await db.event.findFirstOrThrow({ where: { userId: u.id, title: "Dentista (final)" } });
    await deleteEvent(u.id, ev.id, "series", null);
    await syncConnection(connId);
    assert.equal(fake.calendars.get("ricardo@teste.dev")!.get(ev.googleEventId!)!.status, "cancelled");
    const lunch = await db.event.findFirstOrThrow({ where: { userId: u.id, title: { startsWith: "Almoço" } } });
    fake.remoteCancel("ricardo@teste.dev", lunch.googleEventId!);
    const r = await syncConnection(connId);
    assert.equal(r.removed, 1);
    assert.ok((await db.event.findUniqueOrThrow({ where: { id: lunch.id } })).deletedAt);
  });

  await t("série criada no Cortex: não duplica as ocorrências e o cancelamento no Google vira exceção", async () => {
    const ev = await createEvent(u.id, TZ, base({ title: "Treino", startAt: at("2026-12-14", "07:00"), endAt: at("2026-12-14", "08:00"), rrule: "FREQ=WEEKLY;BYDAY=MO" }));
    await syncConnection(connId);
    const g = (await db.event.findUniqueOrThrow({ where: { id: ev.id } })).googleEventId!;
    assert.ok((fake.calendars.get("ricardo@teste.dev")!.get(g)!.recurrence as string[])[0].startsWith("RRULE:FREQ=WEEKLY"));
    fake.remoteEdit("ricardo@teste.dev", g, {}); // força a série a voltar na listagem
    await syncConnection(connId);
    assert.equal(await db.event.count({ where: { userId: u.id, title: "Treino" } }), 1, "ocorrências não viram eventos duplicados");
    // cancelamento de uma ocorrência feito no Google
    const inst = `${g}_20261221`;
    fake.calendars.get("ricardo@teste.dev")!.set(inst, { id: inst, etag: "\"x\"", status: "cancelled", recurringEventId: g, originalStartTime: { dateTime: at("2026-12-21", "07:00").toISOString() }, updated: new Date().toISOString(), seq: 99999 } as never);
    await syncConnection(connId);
    const occ = await occurrences(u.id, at("2026-12-14", "00:00"), at("2026-12-29", "00:00"));
    assert.deepEqual(occ.filter((o) => o.id === ev.id).map((o) => instantToLocal(o.start, TZ).date), ["2026-12-14", "2026-12-28"]);
  });

  await t("syncToken vencido (410): refaz a sincronização completa sem duplicar", async () => {
    const before = await db.event.count({ where: { userId: u.id } });
    fake.expireSyncTokens();
    const r = await syncConnection(connId);
    assert.equal(r.error, null);
    assert.equal(await db.event.count({ where: { userId: u.id } }), before);
  });

  await t("token de acesso vencido é renovado pelo refresh token", async () => {
    const conn = await db.calendarConnection.findUniqueOrThrow({ where: { id: connId } });
    await db.integration.update({ where: { id: conn.integrationId }, data: { tokenExpiresAt: new Date(Date.now() - 1000) } });
    const n = fake.requests.filter((x) => x === "POST /token").length;
    const r = await syncConnection(connId);
    assert.equal(r.error, null);
    assert.equal(fake.requests.filter((x) => x === "POST /token").length, n + 1);
  });

  await t("sincronização fica na auditoria", async () => {
    assert.ok(await db.auditLog.count({ where: { userId: u.id, action: "calendar.synced", actor: "INTEGRATION" } }) >= 5);
    assert.ok(await db.auditLog.count({ where: { userId: u.id, action: "integration.google_calendar.connected" } }) === 1);
  });

  fake.server.close();
  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(async () => { const { db } = await import("../src/server/db"); await db.$disconnect(); });
