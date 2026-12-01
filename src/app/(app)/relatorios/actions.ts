"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentUser } from "@/server/session-user";
import { analyzeReport, generateReport, REPORT_KINDS, ReportError, type ReportKind } from "@/server/domain/reports/reports";
import type { FormState } from "@/app/(app)/actions";

export async function generateReportAction(_: FormState, fd: FormData): Promise<FormState> {
  const { userId, today } = await currentUser();
  const kind = String(fd.get("kind")) as ReportKind;
  const day = String(fd.get("day") || today).slice(0, 10);
  if (!REPORT_KINDS.some((k) => k.kind === kind)) return { ok: false, error: "Escolha um tipo de relatório.", at: Date.now() };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Data inválida.", at: Date.now() };
  let id: string;
  try { id = (await generateReport(userId, kind, day)).id; } catch (e) {
    return { ok: false, error: e instanceof ReportError ? e.message : "Não foi possível gerar o relatório.", at: Date.now() };
  }
  revalidatePath("/relatorios");
  redirect(`/relatorios/${id}`);
}

export async function analyzeReportAction(_: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await currentUser();
  try { await analyzeReport(userId, String(fd.get("id")).slice(0, 40)); } catch (e) {
    return { ok: false, error: e instanceof ReportError ? e.message : "A IA não respondeu agora. Tente de novo.", at: Date.now() };
  }
  revalidatePath(`/relatorios/${String(fd.get("id"))}`);
  return { ok: true, message: "Análise pronta.", at: Date.now() };
}
