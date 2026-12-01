// Avisos e relatórios num banco de TESTE (sem rede: push e IA de roteiro):
//   DATABASE_URL=... npx tsx --conditions=react-server tests/notifications.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";

process.env.CORTEX_AI_PROVIDER = "fake";
process.env.EMBEDDINGS_PROVIDER = "fake";
process.env.CORTEX_PUSH_PROVIDER = "fake";
let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }

async function main() {
  const { db } = await import("../src/server/db");
  const N = await import("../src/server/domain/notifications/notifications");
  const R = await import("../src/server/domain/reports/reports");
  const { createBill } = await import("../src/server/domain/finance/bills");
  const { createEvent } = await import("../src/server/domain/agenda/events");
  const { createNote } = await import("../src/server/domain/memory/notes");
  const { todayIn, addDays, monthStart } = await import("../src/lib/tz");
  const { localToInstant } = await import("../src/lib/agenda/time");
  type Target = import("../src/server/domain/notifications/push").PushTarget;
  type Payload = import("../src/server/domain/notifications/push").PushPayload;

  const TZ = "America/Sao_Paulo";
  const today = todayIn(TZ);
  const at = (hhmm: string, day = today) => localToInstant(day, hhmm, TZ);
  const u = await db.user.create({ data: { email: `nt-${Date.now()}@teste.dev`, timezone: TZ, briefingTime: "07:00", quietStart: "22:00", quietEnd: "07:00" } });
  const x = await db.user.create({ data: { email: `ntx-${Date.now()}@teste.dev`, timezone: TZ } });
  const acc = await db.financialAccount.create({ data: { userId: u.id, name: "Itaú", type: "CHECKING", openingBalance: "2000.00", openingDate: new Date(`${monthStart(today)}T00:00:00Z`) } });
  const base = { categoryId: null, accountId: acc.id, projectId: null, repeatMonthly: false };
  await createBill(u.id, { ...base, description: "Luz", amount: 180, dueDate: today, reminderDaysBefore: 2 });
  await createBill(u.id, { ...base, description: "Internet", amount: 120, dueDate: addDays(today, 2), reminderDaysBefore: 2 });
  await createBill(u.id, { ...base, description: "Seguro", amount: 300, dueDate: addDays(today, 10), reminderDaysBefore: 2 }); // ainda não
  await createBill(u.id, { ...base, description: "Condomínio", amount: 900, dueDate: addDays(today, -3), reminderDaysBefore: 2 });
  const p = await db.project.create({ data: { userId: u.id, slug: "dolphin", name: "Dolphin", status: "IN_PROGRESS", dueDate: new Date(`${addDays(today, 5)}T00:00:00Z`) } });
  await db.task.create({ data: { userId: u.id, projectId: p.id, title: "Enviar proposta", dueDate: new Date(`${addDays(today, -2)}T00:00:00Z`) } });
  await db.financialGoal.create({ data: { userId: u.id, name: "Reserva", targetAmount: "1000", currentAmount: "1000" } });
  const ev = await createEvent(u.id, TZ, { title: "Reunião proposta Dolphin", description: null, location: "Loja Tatuapé", startAt: at("14:00"), endAt: at("15:00"), allDay: false, rrule: null, reminderMinutes: [30], priority: "MEDIUM", context: "PROFESSIONAL", isImportantDate: false, projectId: null });
  await createNote(u.id, { type: "NOTE", title: "Proposta Dolphin: pontos da reunião", content: "Levar tabela de preços da proposta Dolphin.", url: null, language: null, sourceRef: null, projectId: null, tags: [], isPinned: false, inInbox: false });

  const now = at("10:00");
  const types = async () => (await db.notification.findMany({ where: { userId: u.id }, select: { type: true } })).map((n) => n.type).sort();

  await t("varredura cria cada aviso uma vez, com a antecedência de cada conta", async () => {
    const r = await N.scanUser(u.id, now);
    assert.ok(r.created >= 7, `criou ${r.created}`);
    const ty = await types();
    for (const k of ["BILL_DUE", "BILL_OVERDUE", "TASK_OVERDUE", "PROJECT_DEADLINE", "GOAL_REACHED", "EVENT_REMINDER", "DAILY_BRIEFING"]) assert.ok(ty.includes(k as never), `falta ${k}`);
    assert.equal(ty.filter((k) => k === "BILL_DUE").length, 2, "Luz (hoje) e Internet (em 2 dias); Seguro ainda não");
    assert.equal((await N.scanUser(u.id, now)).created, 0, "rodar de novo não repete");
  });

  await t("lembrete da agenda só aparece na hora (13:30 para a reunião das 14:00)", async () => {
    const rem = await db.notification.findFirstOrThrow({ where: { userId: u.id, type: "EVENT_REMINDER", entityId: ev.id } });
    assert.equal(rem.scheduledFor.toISOString(), at("13:30").toISOString());
    assert.ok(!(await N.listNotifications(u.id, 60, now)).some((n) => n.id === rem.id));
    assert.ok((await N.listNotifications(u.id, 60, at("13:31"))).some((n) => n.id === rem.id));
    assert.match(rem.body, /Em 30 min · às 14:00 · Loja Tatuapé/);
  });

  await t("resumo do dia: relatório automático com o que preparar para a reunião", async () => {
    const n = await db.notification.findFirstOrThrow({ where: { userId: u.id, type: "DAILY_BRIEFING" } });
    const rep = await db.report.findFirstOrThrow({ where: { id: n.entityId! } });
    assert.equal(rep.trigger, "SCHEDULED"); assert.equal(rep.status, "READY"); assert.equal(n.link, `/relatorios/${rep.id}`);
    const d = rep.data as { events: { title: string; related: { title: string }[] }[]; bills: { description: string }[]; highlights: string[] };
    assert.equal(d.events[0].title, "Reunião proposta Dolphin");
    assert.ok(d.events[0].related.some((r) => r.title.includes("Proposta Dolphin")), "nota ligada à reunião");
    assert.ok(d.bills.some((b) => b.description === "Condomínio"), "atrasada aparece");
    assert.ok(d.highlights.some((h) => h.includes("atrasada")));
  });

  await t("antes do horário do resumo, nada de resumo", async () => {
    const y = await db.user.create({ data: { email: `nty-${Date.now()}@teste.dev`, timezone: TZ, briefingTime: "11:00" } });
    await N.scanUser(y.id, now);
    assert.equal(await db.report.count({ where: { userId: y.id } }), 0);
  });

  await t("preferência desligada não cria aviso; horários inválidos são recusados", async () => {
    await N.savePrefs(u.id, { TASK_OVERDUE: { on: false, push: false } });
    await db.task.create({ data: { userId: u.id, projectId: p.id, title: "Outra atrasada", dueDate: new Date(`${addDays(today, -1)}T00:00:00Z`) } });
    await N.scanUser(u.id, now);
    assert.equal(await db.notification.count({ where: { userId: u.id, title: { contains: "Outra atrasada" } } }), 0);
    await assert.rejects(N.saveSchedule(u.id, { briefingTime: "25:00", quietStart: null, quietEnd: null }), N.NotificationError);
    await assert.rejects(N.saveSchedule(u.id, { briefingTime: "07:00", quietStart: "22:00", quietEnd: null }), /início e fim/);
  });

  await t("lido e não lido; ninguém marca o aviso de outro", async () => {
    const first = (await N.listNotifications(u.id, 60, now))[0];
    await N.markRead(x.id, first.id);
    assert.equal((await db.notification.findUniqueOrThrow({ where: { id: first.id } })).readAt, null);
    const before = await N.unreadCount(u.id, now);
    await N.markRead(u.id, first.id);
    assert.equal(await N.unreadCount(u.id, now), before - 1);
    assert.ok((await N.markAllRead(u.id)) > 0);
    assert.equal(await N.unreadCount(u.id, new Date()), 0);
  });

  await t("push: entrega o que chegou na hora, junta muitos e apaga celular cancelado", async () => {
    await db.notification.deleteMany({ where: { userId: u.id } });
    await db.pushSubscription.deleteMany({ where: { endpoint: { startsWith: "https://push.teste/" } } });
    await db.pushSubscription.create({ data: { userId: u.id, endpoint: "https://push.teste/ok/1", p256dh: "p".repeat(40), auth: "a".repeat(16) } });
    await db.pushSubscription.create({ data: { userId: u.id, endpoint: "https://push.teste/gone/2", p256dh: "p".repeat(40), auth: "a".repeat(16) } });
    await N.scanUser(u.id, now);
    const pending = await db.notification.count({ where: { userId: u.id, channel: "PUSH", sentAt: null } });
    assert.ok(pending >= 5, "com celular inscrito, os avisos vão para push");
    const sent: { t: Target; p: Payload }[] = [];
    const sender = async (tg: Target, pl: Payload) => { sent.push({ t: tg, p: pl }); return tg.endpoint.includes("/gone/") ? "gone" as const : "ok" as const; };
    const r = await N.deliverPending(now, sender, u.id);
    assert.ok(r.sent >= 4);
    const toOk = sent.filter((s) => s.t.endpoint.endsWith("/ok/1"));
    assert.equal(toOk.length, 3, "2 avisos + 1 resumo");
    assert.match(toOk[2].p.title, /^Mais \d+ avisos no Cortex$/);
    assert.equal(await db.pushSubscription.count({ where: { userId: u.id } }), 1, "inscrição cancelada removida");
    const rem = await db.notification.findFirstOrThrow({ where: { userId: u.id, type: "EVENT_REMINDER" } });
    assert.equal(rem.sentAt, null, "lembrete das 13:30 ainda não");
  });

  await t("silêncio noturno segura contas, mas não o lembrete da agenda", async () => {
    const late = at("23:00");
    await db.notification.create({ data: { userId: u.id, type: "BILL_DUE", channel: "PUSH", title: "Conta noturna", dedupeKey: "t:quiet:1", scheduledFor: late } });
    await db.notification.create({ data: { userId: u.id, type: "EVENT_REMINDER", channel: "PUSH", title: "Lembrete noturno", dedupeKey: "t:quiet:2", scheduledFor: late } });
    const sent: string[] = [];
    await N.deliverPending(late, async (_t, pl) => { sent.push(pl.title); return "ok"; }, u.id);
    assert.ok(sent.includes("Lembrete noturno"));
    assert.ok(!sent.includes("Conta noturna"));
    assert.equal((await db.notification.findFirstOrThrow({ where: { dedupeKey: "t:quiet:1" } })).sentAt, null, "espera o fim do silêncio");
  });

  await t("aviso velho (mais de 24 h) não vai para o celular, mas fica na caixa", async () => {
    await db.notification.create({ data: { userId: u.id, type: "SYSTEM", channel: "PUSH", title: "Velho", dedupeKey: "t:old", scheduledFor: new Date(now.getTime() - 30 * 3600_000) } });
    const sent: string[] = [];
    await N.deliverPending(now, async (_t, pl) => { sent.push(pl.title); return "ok"; }, u.id);
    assert.ok(!sent.includes("Velho"));
    assert.ok((await db.notification.findFirstOrThrow({ where: { dedupeKey: "t:old" } })).failedAt);
  });

  await t("relatório do mês: números iguais aos lançamentos", async () => {
    const day = (d: number) => new Date(`${monthStart(today).slice(0, 8)}${String(d).padStart(2, "0")}T00:00:00Z`);
    const cat = await db.category.create({ data: { userId: u.id, name: "Alimentação", kind: "EXPENSE", color: "#f59e0b" } });
    await db.transaction.createMany({ data: [
      { userId: u.id, type: "INCOME", description: "Salário", amount: "5000", date: day(1), status: "PAID", accountId: acc.id },
      { userId: u.id, type: "EXPENSE", description: "Mercado", amount: "800", date: day(1), status: "PAID", accountId: acc.id, categoryId: cat.id },
      { userId: u.id, type: "EXPENSE", description: "Restaurante", amount: "200", date: day(1), status: "PAID", accountId: acc.id, categoryId: cat.id },
      { userId: u.id, type: "EXPENSE", description: "Cancelada", amount: "999", date: day(1), status: "CANCELED", accountId: acc.id },
    ] });
    const r = await R.generateReport(u.id, "MONTHLY_FINANCE", today);
    const d = r.data as { income: number; expense: number; result: number; categories: { name: string; amount: number; share: number }[]; topExpenses: { description: string }[] };
    assert.equal(d.income, 5000); assert.equal(d.expense, 1000); assert.equal(d.result, 4000);
    assert.deepEqual(d.categories[0], { name: "Alimentação", color: "#f59e0b", amount: 1000, share: 100 });
    assert.ok(!d.topExpenses.some((t) => t.description === "Cancelada"));
    const again = await R.generateReport(u.id, "MONTHLY_FINANCE", today);
    assert.equal(again.id, r.id, "recalcular atualiza o mesmo relatório");
    await assert.rejects(R.generateReport(u.id, "MONTHLY_FINANCE", addDays(today, 40)), R.ReportError);
  });

  await t("análise do Cortex usa os números do relatório; outro usuário não vê", async () => {
    const r = await db.report.findFirstOrThrow({ where: { userId: u.id, type: "MONTHLY_FINANCE", trigger: "ON_DEMAND" } });
    const txt = await R.analyzeReport(u.id, r.id);
    assert.match(txt, /R\$\s?5\.000,00/);
    assert.equal(await R.getReport(x.id, r.id), null);
    await assert.rejects(R.analyzeReport(x.id, r.id), R.ReportError);
    const w = await R.generateReport(u.id, "WEEKLY_REVIEW", today);
    assert.equal(w.periodStart.getUTCDay(), 1, "semana começa na segunda");
    const pj = await R.generateReport(u.id, "PROJECTS", today);
    const pd = pj.data as { projects: { name: string; overdue: number; level: string }[] };
    assert.equal(pd.projects[0].name, "Dolphin"); assert.equal(pd.projects[0].overdue, 2); assert.equal(pd.projects[0].level, "risk");
  });

  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(async () => { const { db } = await import("../src/server/db"); await db.$disconnect(); });
