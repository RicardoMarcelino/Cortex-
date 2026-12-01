import Link from "next/link";
import { Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { financeOptions } from "@/server/domain/finance/options";
import { monthTotals } from "@/server/domain/finance-summary";
import { Card } from "@/components/ui/card";
import { TransactionForm, type TxDefaults } from "@/components/finance/transaction-form";
import { MonthNav } from "@/components/finance/month-nav";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Money, Stat, Tag, inputCls } from "@/components/finance/ui";
import { monthLabel, monthParam } from "@/lib/finance/month-param";
import { ymAdd } from "@/lib/finance/dates";
import { dateOnly } from "@/lib/tz";
import { dateBR, weekdayShort } from "@/lib/format";
import { toggleTransactionStatusAction, trashTransactionAction } from "./actions";

export const metadata = { title: "Lançamentos" };
export const dynamic = "force-dynamic";

type SP = Promise<{ mes?: string; tipo?: string; categoria?: string; conta?: string; editar?: string; projeto?: string; tipo_novo?: string }>;

export default async function Lancamentos({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const { userId, today } = await currentUser();
  const ym = monthParam(sp.mes, today);
  const options = await financeOptions(userId);
  const tipo = ["INCOME", "EXPENSE", "TRANSFER"].includes(sp.tipo ?? "") ? (sp.tipo as "INCOME" | "EXPENSE" | "TRANSFER") : undefined;
  const [kind, ref] = (sp.conta ?? "").split(":");

  const [txs, totals, editing] = await Promise.all([
    db.transaction.findMany({
      where: {
        userId, deletedAt: null, date: { gte: new Date(`${ym}-01`), lt: new Date(`${ymAdd(ym, 1)}-01`) },
        ...(tipo ? { type: tipo } : { type: { not: "INVOICE_PAYMENT" } }),
        ...(sp.categoria ? { categoryId: sp.categoria } : {}),
        ...(kind === "acc" ? { OR: [{ accountId: ref }, { transferAccountId: ref }] } : kind === "card" ? { creditCardId: ref } : {}),
      },
      include: { category: { select: { name: true, color: true } }, account: { select: { name: true } }, transferAccount: { select: { name: true } }, creditCard: { select: { name: true } }, project: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500,
    }),
    monthTotals(userId, `${ym}-01`),
    sp.editar ? db.transaction.findFirst({ where: { id: sp.editar, userId, deletedAt: null } }) : null,
  ]);

  const defaults: TxDefaults | undefined = editing && editing.type !== "INVOICE_PAYMENT" ? {
    id: editing.id, type: editing.type, description: editing.description, amount: Number(editing.amount).toFixed(2).replace(".", ","), date: dateOnly(editing.date),
    status: editing.status === "PAID" ? "PAID" : "PENDING", categoryId: editing.categoryId, origin: editing.creditCardId ? `card:${editing.creditCardId}` : editing.accountId ? `acc:${editing.accountId}` : "",
    transferAccountId: editing.transferAccountId, projectId: editing.projectId, scope: editing.scope, incomeKind: editing.incomeKind, notes: editing.notes,
  } : sp.projeto && options.projects.some((x) => x.id === sp.projeto) ? { projectId: sp.projeto, scope: "BUSINESS", type: sp.tipo_novo === "INCOME" ? "INCOME" : "EXPENSE" } : undefined;
  const fromProject = !editing && defaults?.projectId ? options.projects.find((x) => x.id === defaults.projectId)?.name : null;

  const days = new Map<string, typeof txs>();
  for (const t of txs) { const d = dateOnly(t.date); days.set(d, [...(days.get(d) ?? []), t]); }
  const extra = `${sp.tipo ? `&tipo=${sp.tipo}` : ""}${sp.categoria ? `&categoria=${sp.categoria}` : ""}${sp.conta ? `&conta=${sp.conta}` : ""}`;

  return (
    <div className="space-y-6">
      {options.accounts.length === 0 && (
        <p className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          Cadastre sua primeira conta bancária ou carteira em <Link className="underline" href="/financas/cadastros">Contas e categorias</Link> para o saldo ser calculado.
        </p>
      )}

      <Card title={defaults?.id ? "Editar lançamento" : fromProject ? `Novo lançamento · ${fromProject}` : "Novo lançamento"} action={defaults ? <Link href={`/financas?mes=${ym}`} className="text-xs text-neon">{defaults.id ? "Cancelar edição" : "Limpar"}</Link> : undefined}>
        <TransactionForm key={defaults?.id ?? (defaults?.projectId ? `p-${defaults.projectId}-${defaults.type}` : "novo")} options={options} today={today} defaults={defaults} />
        {editing?.installmentPlanId && <p className="mt-3 text-xs text-slate-500">Esta é uma parcela: a edição vale só para ela.</p>}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav ym={ym} base="/financas" extra={extra} />
        <form className="flex flex-wrap gap-2" role="search">
          <input type="hidden" name="mes" value={ym} />
          <select name="tipo" defaultValue={sp.tipo ?? ""} aria-label="Tipo" className={`${inputCls} w-auto`}><option value="">Todos os tipos</option><option value="INCOME">Receitas</option><option value="EXPENSE">Despesas</option><option value="TRANSFER">Transferências</option></select>
          <select name="categoria" defaultValue={sp.categoria ?? ""} aria-label="Categoria" className={`${inputCls} w-auto`}><option value="">Todas as categorias</option>{options.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select name="conta" defaultValue={sp.conta ?? ""} aria-label="Conta ou cartão" className={`${inputCls} w-auto`}><option value="">Todas as contas</option>{options.accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>)}{options.cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}</option>)}</select>
          <button className="h-10 rounded-xl border border-line px-3 text-sm text-slate-200 hover:border-neon/40">Filtrar</button>
        </form>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Receitas" value={totals.income} tone="in" sub={totals.pendingIncome ? `+ ${totals.pendingIncome.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} a receber` : undefined} />
        <Stat label="Despesas" value={totals.expense} tone="out" sub="inclui compras no cartão" />
        <Stat label="Resultado" value={totals.income - totals.expense} />
        <Stat label="A pagar (fora do cartão)" value={totals.pendingExpense} />
      </section>

      <Card title={`Lançamentos · ${monthLabel(ym)}`}>
        {txs.length === 0 ? <EmptyState>Nenhum lançamento neste mês{extra ? " com esses filtros" : ""}.</EmptyState> : (
          <div className="space-y-5">
            {[...days].map(([day, list]) => (
              <section key={day}>
                <h3 className="mb-1 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">{weekdayShort(day)}, {dateBR(day, { day: "2-digit", month: "long" })}</h3>
                <ul className="divide-y divide-line">
                  {list.map((t) => {
                    const where = t.type === "TRANSFER" ? `${t.account?.name ?? "?"} → ${t.transferAccount?.name ?? "?"}` : t.creditCard ? `Cartão ${t.creditCard.name}` : t.account?.name ?? "sem conta";
                    return (
                      <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                        <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: t.type === "TRANSFER" ? "#64748b" : t.category?.color ?? "#334155" }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-slate-100">{t.description}</span>
                          <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            {t.type === "TRANSFER" ? "Transferência" : t.category?.name ?? "Sem categoria"} · {where}
                            {t.project && <Tag tone="cyan">{t.project.name}</Tag>}
                            {t.status === "PENDING" && <Tag tone="amber">{t.creditCard ? "na fatura" : t.type === "INCOME" ? "a receber" : "a pagar"}</Tag>}
                            {t.isDemo && <Tag tone="amber">demo</Tag>}
                          </span>
                        </span>
                        <Money value={Number(t.amount)} signed={t.type === "INCOME" ? "in" : t.type === "EXPENSE" ? "out" : undefined} className="w-32 text-right text-sm" />
                        <span className="flex items-center gap-0.5">
                          {!t.creditCardId && t.type !== "TRANSFER" && (
                            <form action={toggleTransactionStatusAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={t.status} />
                              <ConfirmSubmit title={t.status === "PAID" ? "Marcar como pendente" : "Marcar como pago"} className="text-slate-400 hover:bg-white/5 hover:text-emerald-300">
                                {t.status === "PAID" ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5" />}</ConfirmSubmit></form>
                          )}
                          <Link href={`/financas?mes=${ym}&editar=${t.id}`} title="Editar" aria-label="Editar" className="rounded-lg px-2.5 py-1.5 text-slate-400 hover:bg-white/5 hover:text-sky-300"><Pencil className="size-3.5" /></Link>
                          <form action={trashTransactionAction}><input type="hidden" name="id" value={t.id} />
                            {t.installmentPlanId && <input type="hidden" name="all" value="0" />}
                            <ConfirmSubmit title="Enviar para a lixeira" message={`Enviar "${t.description}" para a lixeira?`} className="text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit>
                          </form>
                          {t.installmentPlanId && (
                            <form action={trashTransactionAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="all" value="1" />
                              <ConfirmSubmit title="Apagar todas as parcelas" message={`Enviar TODAS as parcelas de "${t.description.replace(/ \(\d+\/\d+\)$/, "")}" para a lixeira?`} className="text-[10px] text-slate-500 hover:text-rose-300">todas</ConfirmSubmit>
                            </form>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
