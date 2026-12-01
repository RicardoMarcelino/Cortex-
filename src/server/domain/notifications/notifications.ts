import "server-only";
import { db } from "@/server/db";
import { money } from "@/lib/format";
import { addDays, addMonths, dateOnly, diffDays, monthStart, todayIn } from "@/lib/tz";
import { localToInstant } from "@/lib/agenda/time";
import { HHMM, isQuiet, localHHMM, mondayOf, NOTIFICATION_TYPES, TYPE_META, weekday, whenText, type NotificationTypeName } from "@/lib/notifications/meta";
import { generateReport } from "@/server/domain/reports/reports";
import { pushConfigured, sendPush, type PushSender } from "./push";

export class NotificationError extends Error {}

// ------------------------------------------------------------------------------------ preferências

export type Pref = { on: boolean; push: boolean };
export async function prefsMap(userId: string): Promise<Record<NotificationTypeName, Pref>> {
  const rows = await db.notificationPreference.findMany({ where: { userId } });
  const out = {} as Record<NotificationTypeName, Pref>;
  for (const t of NOTIFICATION_TYPES) {
    const r = rows.find((x) => x.type === t);
    out[t] = r ? { on: r.inApp, push: r.inApp && r.push } : { on: true, push: TYPE_META[t].push };
  }
  return out;
}

export async function savePrefs(userId: string, prefs: Partial<Record<NotificationTypeName, Pref>>) {
  await db.$transaction(Object.entries(prefs).map(([type, p]) => db.notificationPreference.upsert({
    where: { userId_type: { userId, type: type as NotificationTypeName } },
    create: { userId, type: type as NotificationTypeName, inApp: p!.on, push: p!.on && p!.push, email: false },
    update: { inApp: p!.on, push: p!.on && p!.push },
  })));
}

export async function saveSchedule(userId: string, s: { briefingTime: string; quietStart: string | null; quietEnd: string | null }) {
  if (!HHMM.test(s.briefingTime)) throw new NotificationError("Horário do resumo inválido (use HH:MM).");
  if ((s.quietStart && !HHMM.test(s.quietStart)) || (s.quietEnd && !HHMM.test(s.quietEnd))) throw new NotificationError("Horário do silêncio inválido (use HH:MM).");
  if (Boolean(s.quietStart) !== Boolean(s.quietEnd)) throw new NotificationError("Preencha início e fim do silêncio, ou deixe os dois vazios.");
  await db.user.update({ where: { id: userId }, data: { briefingTime: s.briefingTime, quietStart: s.quietStart, quietEnd: s.quietEnd } });
}

// ---------------------------------------------------------------------------------- caixa de avisos

export async function listNotifications(userId: string, take = 60, now = new Date()) {
  return db.notification.findMany({ where: { userId, scheduledFor: { lte: now } }, orderBy: [{ scheduledFor: "desc" }, { createdAt: "desc" }], take });
}
export async function unreadCount(userId: string, now = new Date()) {
  return db.notification.count({ where: { userId, readAt: null, scheduledFor: { lte: now } } });
}
export async function markRead(userId: string, id: string) {
  await db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
}
export async function markAllRead(userId: string) {
  const r = await db.notification.updateMany({ where: { userId, readAt: null, scheduledFor: { lte: new Date() } }, data: { readAt: new Date() } });
  return r.count;
}

// ------------------------------------------------------------------------------------------ varredura

type Cand = { type: NotificationTypeName; title: string; body: string; link: string | null; entityType?: string; entityId?: string; dedupeKey: string; scheduledFor?: Date };
const d0 = (iso: string) => new Date(`${iso}T00:00:00Z`);
const br = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

/**
 * Olha os dados do usuário e cria os avisos que ainda não existem (cada um tem uma chave única,
 * então rodar de novo não repete). Também prepara os relatórios agendados.
 */
export async function scanUser(userId: string, now = new Date()) {
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, briefingTime: true } });
  const tz = u.timezone, today = todayIn(tz, now), hhmm = localHHMM(now, tz);
  const c: Cand[] = [];

  const [bills, invoices, tasks, projects, goals, events] = await Promise.all([
    db.bill.findMany({ where: { userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { gte: d0(addDays(today, -60)), lte: d0(addDays(today, 30)) } }, select: { id: true, description: true, amount: true, dueDate: true, reminderDaysBefore: true } }),
    db.cardInvoice.findMany({ where: { userId, status: { not: "PAID" }, dueDate: { gte: d0(today), lte: d0(addDays(today, 3)) } }, include: { creditCard: { select: { name: true } } } }),
    db.task.findMany({ where: { userId, deletedAt: null, project: { deletedAt: null }, status: { notIn: ["DONE", "CANCELED"] }, dueDate: { lt: d0(today), gte: d0(addDays(today, -30)) } }, take: 50, select: { id: true, title: true, dueDate: true, project: { select: { name: true, slug: true } } } }),
    db.project.findMany({ where: { userId, deletedAt: null, status: { notIn: ["COMPLETED", "ARCHIVED", "IDEA"] }, dueDate: { gte: d0(today), lte: d0(addDays(today, 7)) } }, select: { id: true, name: true, slug: true, dueDate: true } }),
    db.financialGoal.findMany({ where: { userId }, select: { id: true, name: true, targetAmount: true, currentAmount: true } }),
    db.event.findMany({ where: { userId, deletedAt: null, NOT: { reminderMinutes: { isEmpty: true } } }, select: { id: true, title: true, location: true, reminderMinutes: true } }),
  ]);

  for (const b of bills) {
    const due = dateOnly(b.dueDate), days = diffDays(today, due);
    if (days > Math.max(0, b.reminderDaysBefore)) continue; // cada conta avisa com a antecedência que você escolheu
    if (days < 0) c.push({ type: "BILL_OVERDUE", title: `Conta atrasada: ${b.description}`, body: `${money(Number(b.amount))} · ${whenText(days)} (${br(due)})`, link: "/financas/contas", entityType: "Bill", entityId: b.id, dedupeKey: `bill:${b.id}:overdue:${due}` });
    else c.push({ type: "BILL_DUE", title: `${b.description} ${whenText(days)}`, body: `${money(Number(b.amount))} · vencimento ${br(due)}`, link: "/financas/contas", entityType: "Bill", entityId: b.id, dedupeKey: `bill:${b.id}:due:${due}` });
  }
  for (const i of invoices) {
    const left = Number(i.totalAmount) - Number(i.paidAmount);
    if (left <= 0.004) continue;
    const due = dateOnly(i.dueDate);
    c.push({ type: "INVOICE_DUE", title: `Fatura ${i.creditCard.name} ${whenText(diffDays(today, due))}`, body: `${money(left)} a pagar · vencimento ${br(due)}`, link: "/financas/cartoes", entityType: "CardInvoice", entityId: i.id, dedupeKey: `invoice:${i.id}:due:${due}` });
  }
  for (const t of tasks) {
    c.push({ type: "TASK_OVERDUE", title: `Tarefa atrasada: ${t.title}`, body: `${t.project?.name ?? "Projeto"} · prazo ${br(dateOnly(t.dueDate!))}`, link: t.project ? `/projetos/${t.project.slug}/tarefa/${t.id}` : null, entityType: "Task", entityId: t.id, dedupeKey: `task:${t.id}:overdue` });
  }
  for (const p of projects) {
    const due = dateOnly(p.dueDate!);
    c.push({ type: "PROJECT_DEADLINE", title: `Prazo do projeto ${p.name}`, body: diffDays(today, due) === 0 ? "O prazo é hoje." : `Faltam ${diffDays(today, due)} dia(s): ${br(due)}.`, link: `/projetos/${p.slug}`, entityType: "Project", entityId: p.id, dedupeKey: `project:${p.id}:deadline:${due}` });
  }
  for (const g of goals) {
    if (Number(g.targetAmount) > 0 && Number(g.currentAmount) >= Number(g.targetAmount)) {
      c.push({ type: "GOAL_REACHED", title: `Meta alcançada: ${g.name}`, body: `Você chegou a ${money(Number(g.currentAmount))} de ${money(Number(g.targetAmount))}.`, link: "/financas/metas", entityType: "FinancialGoal", entityId: g.id, dedupeKey: `goal:${g.id}:reached` });
    }
  }
  // lembretes da agenda: um aviso por ocorrência e por lembrete, agendado para a hora certa (até 24 h à frente)
  if (events.length) {
    const { occurrences } = await import("@/server/domain/agenda/events");
    const occ = await occurrences(userId, now, new Date(now.getTime() + 29 * 86_400_000)); // lembretes vão até 28 dias antes
    const rem = new Map(events.map((e) => [e.id, e]));
    for (const o of occ) {
      const e = rem.get(o.id);
      if (!e || o.start <= now) continue;
      for (const m of e.reminderMinutes) {
        const at = new Date(o.start.getTime() - m * 60_000);
        if (at.getTime() > now.getTime() + 24 * 3600_000) continue;
        const when = o.allDay ? "hoje (dia todo)" : `às ${localHHMM(o.start, tz)}`;
        c.push({ type: "EVENT_REMINDER", title: e.title, body: `${m === 0 ? "Agora" : m < 60 ? `Em ${m} min` : m % 1440 === 0 ? `Em ${m / 1440} dia(s)` : `Em ${Math.round(m / 60)} h`} · ${when}${e.location ? ` · ${e.location}` : ""}`, link: `/agenda/evento/${e.id}`, entityType: "Event", entityId: e.id, dedupeKey: `event:${e.id}:${o.start.toISOString()}:${m}`, scheduledFor: at < now ? now : at });
      }
    }
  }

  // relatórios agendados: resumo diário, revisão de segunda-feira e fechamento do mês
  if (hhmm >= u.briefingTime) {
    const at = localToInstant(today, u.briefingTime, tz);
    const daily = await ensureScheduled(userId, "DAILY_BRIEFING", today);
    if (daily) c.push({ type: "DAILY_BRIEFING", title: "Seu resumo do dia está pronto", body: daily.highlights.slice(0, 2).join(" "), link: `/relatorios/${daily.id}`, entityType: "Report", entityId: daily.id, dedupeKey: `briefing:${today}`, scheduledFor: at });
    if (weekday(today) === 1) {
      const wk = await ensureScheduled(userId, "WEEKLY_REVIEW", addDays(mondayOf(today), -7));
      if (wk) c.push({ type: "WEEKLY_FINANCE_REVIEW", title: "Revisão da semana pronta", body: wk.highlights.slice(0, 2).join(" "), link: `/relatorios/${wk.id}`, entityType: "Report", entityId: wk.id, dedupeKey: `weekly:${mondayOf(today)}`, scheduledFor: at });
    }
    if (today.endsWith("-01")) {
      const prev = monthStart(addMonths(today, -1));
      const mf = await ensureScheduled(userId, "MONTHLY_FINANCE", prev);
      await ensureScheduled(userId, "PROJECTS", prev);
      if (mf) c.push({ type: "SYSTEM", title: "Relatório do mês pronto", body: mf.highlights[0] ?? "", link: `/relatorios/${mf.id}`, entityType: "Report", entityId: mf.id, dedupeKey: `monthly:${prev.slice(0, 7)}`, scheduledFor: at });
    }
  }

  const prefs = await prefsMap(userId);
  const hasPush = pushConfigured() && (await db.pushSubscription.count({ where: { userId } })) > 0;
  const rows = c.filter((x) => prefs[x.type].on).map((x) => ({
    userId, type: x.type, channel: (hasPush && prefs[x.type].push ? "PUSH" : "IN_APP") as "PUSH" | "IN_APP",
    title: x.title.slice(0, 200), body: x.body.slice(0, 2000), link: x.link, entityType: x.entityType ?? null, entityId: x.entityId ?? null,
    dedupeKey: x.dedupeKey.slice(0, 200), scheduledFor: x.scheduledFor ?? now, sentAt: hasPush && prefs[x.type].push ? null : now,
  }));
  const r = rows.length ? await db.notification.createMany({ data: rows, skipDuplicates: true }) : { count: 0 };
  await db.user.update({ where: { id: userId }, data: { notifiedAt: now } });
  return { created: r.count, candidates: c.length };
}

/** Relatório agendado do período: gera uma vez e devolve id + destaques. */
async function ensureScheduled(userId: string, kind: "DAILY_BRIEFING" | "WEEKLY_REVIEW" | "MONTHLY_FINANCE" | "PROJECTS", anyDay: string) {
  const { periodFor } = await import("@/server/domain/reports/reports");
  const start = periodFor(kind, anyDay).start;
  let r = await db.report.findUnique({ where: { userId_type_periodStart_trigger: { userId, type: kind, periodStart: d0(start), trigger: "SCHEDULED" } } });
  if (!r || r.status !== "READY") {
    try { r = await generateReport(userId, kind, start, "SCHEDULED"); } catch (e) { console.error("[cortex] relatório agendado falhou", e); return null; }
  }
  return { id: r.id, highlights: ((r.data as { highlights?: string[] } | null)?.highlights ?? []) };
}

/** Na tela, varre de novo no máximo a cada 5 minutos (o agendamento cobre o resto). */
export async function scanIfStale(userId: string, now = new Date()) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { notifiedAt: true } });
  if (u?.notifiedAt && now.getTime() - u.notifiedAt.getTime() < 5 * 60_000) return null;
  return scanUser(userId, now);
}

// ------------------------------------------------------------------------------------------ entrega

/**
 * Envia por push os avisos que já chegaram na hora. Respeita o silêncio noturno (menos lembretes da agenda),
 * junta muitos avisos num só e descarta inscrições que o celular cancelou.
 */
export async function deliverPending(now = new Date(), sender: PushSender = sendPush, onlyUser?: string) {
  const due = await db.notification.findMany({
    where: { channel: "PUSH", sentAt: null, failedAt: null, scheduledFor: { lte: now }, ...(onlyUser ? { userId: onlyUser } : {}) },
    orderBy: { scheduledFor: "asc" }, take: 500,
    include: { user: { select: { timezone: true, quietStart: true, quietEnd: true } } },
  });
  const byUser = new Map<string, typeof due>();
  for (const n of due) byUser.set(n.userId, [...(byUser.get(n.userId) ?? []), n]);
  let sent = 0, expired = 0, deferred = 0;
  for (const [userId, list] of byUser) {
    const subs = await db.pushSubscription.findMany({ where: { userId } });
    const quiet = isQuiet(localHHMM(now, list[0].user.timezone), list[0].user.quietStart, list[0].user.quietEnd);
    const stale = list.filter((n) => now.getTime() - n.scheduledFor.getTime() > 24 * 3600_000);
    if (stale.length) { await db.notification.updateMany({ where: { id: { in: stale.map((n) => n.id) } }, data: { failedAt: now, error: "Expirou sem envio por push (continua na caixa de avisos)." } }); expired += stale.length; }
    const fresh = list.filter((n) => !stale.includes(n));
    const ready = fresh.filter((n) => !quiet || TYPE_META[n.type as NotificationTypeName].ignoresQuiet);
    deferred += fresh.length - ready.length;
    if (!ready.length) continue;
    if (!subs.length) { await db.notification.updateMany({ where: { id: { in: ready.map((n) => n.id) } }, data: { channel: "IN_APP", sentAt: now, error: "Sem celular inscrito." } }); continue; }
    // muitos de uma vez: os 2 primeiros e um resumo
    const payloads = ready.length > 3
      ? [...ready.slice(0, 2).map((n) => ({ title: n.title, body: n.body, link: n.link, tag: n.dedupeKey ?? n.id })), { title: `Mais ${ready.length - 2} avisos no Cortex`, body: ready.slice(2, 5).map((n) => n.title).join(" · "), link: "/notificacoes", tag: `resumo-${now.getTime()}` }]
      : ready.map((n) => ({ title: n.title, body: n.body, link: n.link, tag: n.dedupeKey ?? n.id }));
    let anyOk = false;
    for (const s of subs) {
      let alive = true;
      for (const p of payloads) {
        if (!alive) break;
        const r = await sender({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, p);
        if (r === "gone") { await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => null); alive = false; }
        else if (r === "ok") anyOk = true;
      }
      if (alive) await db.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: now } }).catch(() => null);
    }
    await db.notification.updateMany({ where: { id: { in: ready.map((n) => n.id) } }, data: anyOk ? { sentAt: now, error: null } : { error: "Falha no envio; nova tentativa no próximo ciclo." } });
    if (anyOk) sent += ready.length;
  }
  return { sent, expired, deferred };
}

/** Para o agendamento: todos os usuários com algo para olhar. */
export async function runAll(now = new Date()) {
  const users = await db.user.findMany({ select: { id: true } });
  let created = 0;
  for (const u of users) {
    try { created += (await scanUser(u.id, now)).created; } catch (e) { console.error("[cortex] varredura falhou", u.id, e); }
  }
  const d = await deliverPending(now);
  return { users: users.length, created, ...d };
}

