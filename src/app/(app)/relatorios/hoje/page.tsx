import { redirect } from "next/navigation";
import { currentUser } from "@/server/session-user";
import { generateReport } from "@/server/domain/reports/reports";

export const dynamic = "force-dynamic";

/** Atalho do Dashboard: recalcula o resumo de hoje agora (o automático das 7h é uma foto daquela hora). */
export default async function Hoje() {
  const { userId, today } = await currentUser();
  const { id } = await generateReport(userId, "DAILY_BRIEFING", today);
  redirect(`/relatorios/${id}`);
}
