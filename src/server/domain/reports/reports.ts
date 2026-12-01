import "server-only";
import { generateText } from "ai";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { aiEnabled, chatModel } from "@/server/ai/models";
import { addDays, addMonths, monthStart, todayIn } from "@/lib/tz";
import { mondayOf } from "@/lib/notifications/meta";
import { buildDailyBriefing, buildMonthlyFinance, buildProjects, buildWeeklyReview } from "./build";

export type ReportKind = "DAILY_BRIEFING" | "WEEKLY_REVIEW" | "MONTHLY_FINANCE" | "PROJECTS";
export const REPORT_KINDS: { kind: ReportKind; label: string; hint: string; period: "dia" | "semana" | "mes" }[] = [
  { kind: "DAILY_BRIEFING", label: "Resumo do dia", hint: "Agenda, contas, tarefas e o que a Memória sabe sobre cada compromisso.", period: "dia" },
  { kind: "WEEKLY_REVIEW", label: "Revisão da semana", hint: "Gastos, tarefas feitas, anotações e o que vem na próxima semana.", period: "semana" },
  { kind: "MONTHLY_FINANCE", label: "Finanças do mês", hint: "Entradas, saídas, categorias, maiores gastos e comparação com o mês anterior.", period: "mes" },
  { kind: "PROJECTS", label: "Projetos do mês", hint: "Saúde, progresso, atrasos e orçamento de cada projeto.", period: "mes" },
];
export const KIND_LABEL = Object.fromEntries(REPORT_KINDS.map((k) => [k.kind, k.label])) as Record<ReportKind, string>;

export class ReportError extends Error {}

/** Normaliza o período: dia, segunda-feira da semana ou primeiro dia do mês. */
export function periodFor(kind: ReportKind, anyDay: string) {
  if (kind === "DAILY_BRIEFING") return { start: anyDay, end: anyDay };
  if (kind === "WEEKLY_REVIEW") { const s = mondayOf(anyDay); return { start: s, end: addDays(s, 6) }; }
  const s = monthStart(anyDay); return { start: s, end: addDays(addMonths(s, 1), -1) };
}

function titleFor(kind: ReportKind, start: string, end: string) {
  const br = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
  if (kind === "DAILY_BRIEFING") return `Resumo do dia ${br(start)}/${start.slice(0, 4)}`;
  if (kind === "WEEKLY_REVIEW") return `Revisão da semana ${br(start)} a ${br(end)}`;
  const m = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${start}T12:00:00Z`));
  return `${kind === "PROJECTS" ? "Projetos" : "Finanças"} de ${m}`;
}

/** Calcula (ou recalcula) um relatório e guarda os números. Um por tipo, período e origem. */
export async function generateReport(userId: string, kind: ReportKind, anyDay: string, trigger: "ON_DEMAND" | "SCHEDULED" = "ON_DEMAND") {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const today = todayIn(user.timezone);
  const { start, end } = periodFor(kind, anyDay);
  if (start > today) throw new ReportError("Esse período ainda não começou.");
  const key = { userId_type_periodStart_trigger: { userId, type: kind, periodStart: new Date(`${start}T00:00:00Z`), trigger } };
  const base = { title: titleFor(kind, start, end), periodEnd: new Date(`${end}T00:00:00Z`) };
  await db.report.upsert({ where: key, create: { userId, type: kind, trigger, periodStart: key.userId_type_periodStart_trigger.periodStart, status: "GENERATING", ...base }, update: { status: "GENERATING", error: null, ...base } });
  try {
    const data = kind === "DAILY_BRIEFING" ? await buildDailyBriefing(userId, start, user.timezone)
      : kind === "WEEKLY_REVIEW" ? await buildWeeklyReview(userId, start, user.timezone)
      : kind === "MONTHLY_FINANCE" ? await buildMonthlyFinance(userId, start, today)
      : await buildProjects(userId, start, today, user.timezone);
    return await db.report.update({ where: key, data: { status: "READY", data: data as unknown as Prisma.InputJsonValue, summary: null, completedAt: new Date() } });
  } catch (e) {
    await db.report.update({ where: key, data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "falha" } });
    throw e;
  }
}

export async function listReports(userId: string, take = 40) {
  return db.report.findMany({ where: { userId }, orderBy: [{ periodStart: "desc" }, { createdAt: "desc" }], take, select: { id: true, type: true, title: true, status: true, trigger: true, periodStart: true, completedAt: true } });
}

export async function getReport(userId: string, id: string) {
  return db.report.findFirst({ where: { id, userId } });
}

/**
 * Análise do Cortex: a IA escreve a leitura dos números JÁ calculados. Ela recebe só esses números
 * e não pode trazer outros. O texto fica guardado no relatório, marcado como escrito pela IA.
 */
export async function analyzeReport(userId: string, id: string) {
  const r = await getReport(userId, id);
  if (!r || r.status !== "READY" || !r.data) throw new ReportError("Relatório não encontrado ou ainda não pronto.");
  if (!aiEnabled()) throw new ReportError("A IA não está ligada: falta a chave no servidor.");
  const out = await generateText({
    model: chatModel(), maxOutputTokens: 700,
    system: "Você é o Cortex. Escreva em português do Brasil uma leitura curta (até 6 frases) do relatório abaixo: o que foi bem, o que pede atenção e um padrão que se repete. Use SOMENTE os números do JSON; não invente valores, datas nem fatos. Sem markdown.",
    prompt: `Relatório: ${r.title}\nDados (JSON):\n${JSON.stringify(r.data).slice(0, 12_000)}`,
  });
  const text = out.text.trim().slice(0, 3000);
  if (!text) throw new ReportError("A IA não devolveu texto. Tente de novo.");
  await db.report.update({ where: { id: r.id }, data: { summary: text } });
  return text;
}
