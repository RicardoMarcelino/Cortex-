import { auth } from "@/auth";
import { db } from "@/server/db";
import { isId } from "@/lib/ids";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = String(v ?? "");
  // evita fórmulas maliciosas ao abrir no Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Lançamentos do período do relatório, em CSV (separador ;, padrão do Excel no Brasil). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Não autorizado", { status: 401 });
  const { id } = await params;
  if (!isId(id)) return new Response("Não encontrado", { status: 404 });
  const r = await db.report.findFirst({ where: { id: id.slice(0, 40), userId: session.user.id } });
  if (!r) return new Response("Não encontrado", { status: 404 });
  const end = new Date(r.periodEnd.getTime() + 86_400_000);
  const rows = await db.transaction.findMany({
    where: { userId: session.user.id, deletedAt: null, date: { gte: r.periodStart, lt: end }, type: { in: ["INCOME", "EXPENSE"] } }, orderBy: { date: "asc" },
    select: { date: true, type: true, description: true, amount: true, status: true, category: { select: { name: true } }, account: { select: { name: true } }, creditCard: { select: { name: true } } },
  });
  const lines = [["Data", "Tipo", "Descrição", "Valor", "Status", "Categoria", "Conta ou cartão"].join(";"),
    ...rows.map((t) => [t.date.toISOString().slice(0, 10), t.type === "INCOME" ? "Receita" : "Despesa", t.description, Number(t.amount).toFixed(2).replace(".", ","), t.status, t.category?.name ?? "", t.account?.name ?? t.creditCard?.name ?? ""].map(cell).join(";"))];
  const name = `cortex-${r.periodStart.toISOString().slice(0, 10)}-a-${r.periodEnd.toISOString().slice(0, 10)}.csv`;
  return new Response("﻿" + lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" } });
}
