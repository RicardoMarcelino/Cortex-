import Link from "next/link";
import { CreditCard as CardIcon } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Field, Money, Tag, inputCls } from "@/components/finance/ui";
import { invoiceStatus } from "@/lib/finance/invoice-cycle";
import { monthLabel } from "@/lib/finance/month-param";
import { dateOnly } from "@/lib/tz";
import { dateBR } from "@/lib/format";
import { archiveCardAction, createCardAction, payInvoiceAction } from "../actions";

export const metadata = { title: "Cartões" };
export const dynamic = "force-dynamic";

const STATUS = { OPEN: ["aberta", "cyan"], CLOSED: ["fechada", "amber"], PAID: ["paga", "green"], OVERDUE: ["vencida", "red"] } as const;

export default async function Cartoes({ searchParams }: { searchParams: Promise<{ fatura?: string }> }) {
  const sp = await searchParams;
  const { userId, today } = await currentUser();
  const [cards, accounts] = await Promise.all([
    db.creditCard.findMany({
      where: { userId }, orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      include: { paymentAccount: { select: { name: true } }, invoices: { orderBy: { referenceMonth: "asc" }, where: { OR: [{ status: { not: "PAID" } }, { referenceMonth: { gte: new Date(`${today.slice(0, 7)}-01`) } }] } } },
    }),
    db.financialAccount.findMany({ where: { userId, isActive: true }, select: { id: true, name: true } }),
  ]);
  const detail = sp.fatura ? await db.cardInvoice.findFirst({
    where: { id: sp.fatura, userId },
    include: { creditCard: { select: { name: true } }, purchases: { where: { deletedAt: null }, orderBy: { date: "asc" }, include: { category: { select: { name: true } } } } },
  }) : null;

  return (
    <div className="space-y-6">
      {detail && (
        <Card title={`Fatura ${detail.creditCard.name} · ${monthLabel(dateOnly(detail.referenceMonth).slice(0, 7))}`} action={<Link href="/financas/cartoes" className="text-xs text-neon">Fechar</Link>}>
          <p className="mb-3 text-xs text-slate-500">Fecha em {dateBR(dateOnly(detail.closingDate))} · vence em {dateBR(dateOnly(detail.dueDate))}</p>
          {detail.purchases.length === 0 ? <EmptyState>Sem compras nesta fatura.</EmptyState> : (
            <ul className="divide-y divide-line">
              {detail.purchases.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-14 text-xs text-slate-500">{dateBR(dateOnly(p.date))}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-200">{p.description}</span>
                  <span className="hidden text-xs text-slate-500 sm:block">{p.category?.name ?? "Sem categoria"}</span>
                  <Money value={Number(p.amount)} className="w-28 text-right" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {cards.length === 0 && <EmptyState>Nenhum cartão cadastrado. Cadastre abaixo para lançar compras parceladas e acompanhar as faturas.</EmptyState>}

      <div className="grid gap-4 xl:grid-cols-2">
        {cards.map((c) => {
          const open = c.invoices.filter((i) => i.status !== "PAID");
          const used = open.reduce((s, i) => s + Number(i.totalAmount) - Number(i.paidAmount), 0);
          const limit = Number(c.limitAmount);
          const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
          return (
            <Card key={c.id} title={c.name} icon={<CardIcon className="size-4" />} className={c.isActive ? "" : "opacity-60"}
              action={<form action={archiveCardAction}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={c.isActive ? "0" : "1"} /><ConfirmSubmit className="text-slate-500 hover:text-white">{c.isActive ? "Arquivar" : "Reativar"}</ConfirmSubmit></form>}>
              <p className="text-xs text-slate-500">{c.lastFourDigits ? `final ${c.lastFourDigits} · ` : ""}fecha dia {c.closingDay} · vence dia {c.dueDay}{c.paymentAccount ? ` · paga pela ${c.paymentAccount.name}` : ""}{c.isDemo ? " · demo" : ""}</p>
              {limit > 0 && (
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-slate-400"><span>Limite usado</span><span className="tabular font-mono">{pct}% de <Money value={limit} /></span></div>
                  <div className="mt-1 h-2 rounded-full bg-white/5"><div className={`h-2 rounded-full ${pct > 80 ? "bg-rose-400" : "bg-neon"}`} style={{ width: `${pct}%` }} /></div>
                </div>
              )}
              <ul className="mt-4 space-y-2">
                {c.invoices.length === 0 && <li><EmptyState>Nenhuma fatura ainda.</EmptyState></li>}
                {c.invoices.map((i) => {
                  const closing = dateOnly(i.closingDate); const due = dateOnly(i.dueDate);
                  const total = Number(i.totalAmount); const paidAmt = Number(i.paidAmount);
                  const st = invoiceStatus(today, closing, due, total, paidAmt);
                  const [label, tone] = STATUS[st];
                  const rest = Math.max(0, total - paidAmt);
                  return (
                    <li key={i.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/financas/cartoes?fatura=${i.id}`} className="text-sm font-medium text-white hover:text-neon">{monthLabel(dateOnly(i.referenceMonth).slice(0, 7))}</Link>
                        <Tag tone={tone}>{label}</Tag>
                        <span className="text-xs text-slate-500">vence {dateBR(due)}</span>
                        <Money value={total} className="ml-auto text-sm text-white" />
                      </div>
                      {paidAmt > 0 && st !== "PAID" && <p className="mt-1 text-xs text-slate-500">Já pago: <Money value={paidAmt} /> · falta <Money value={rest} /></p>}
                      {st !== "PAID" && rest > 0 && (
                        <ActionForm action={payInvoiceAction} className="mt-2 flex flex-wrap items-center gap-1.5">
                          <input type="hidden" name="invoiceId" value={i.id} />
                          <input name="amount" defaultValue={rest.toFixed(2).replace(".", ",")} inputMode="decimal" aria-label="Valor do pagamento" className={`${inputCls} h-8 w-28 text-xs`} />
                          <select name="accountId" defaultValue={c.paymentAccountId ?? accounts[0]?.id ?? ""} aria-label="Conta" className={`${inputCls} h-8 w-auto text-xs`}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                          <input type="date" name="date" defaultValue={today} aria-label="Data" className={`${inputCls} h-8 w-auto text-xs`} />
                          <ConfirmSubmit message="Confirmar o pagamento da fatura? O valor sai do saldo da conta escolhida." className="border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20">Pagar fatura</ConfirmSubmit>
                        </ActionForm>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>

      <Card title="Novo cartão de crédito">
        <ActionForm action={createCardAction} resetOnSuccess className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <Field label="Nome" htmlFor="c-name" className="col-span-2"><input id="c-name" name="name" required maxLength={60} placeholder="Ex.: Nubank" className={inputCls} /></Field>
          <Field label="Fecha dia" htmlFor="c-close"><input id="c-close" name="closingDay" type="number" min={1} max={31} required defaultValue={1} className={inputCls} /></Field>
          <Field label="Vence dia" htmlFor="c-due"><input id="c-due" name="dueDay" type="number" min={1} max={31} required defaultValue={10} className={inputCls} /></Field>
          <Field label="Limite (R$)" htmlFor="c-limit"><input id="c-limit" name="limit" inputMode="decimal" placeholder="5.000" className={inputCls} /></Field>
          <Field label="Final (4 dígitos)" htmlFor="c-last4"><input id="c-last4" name="last4" maxLength={4} inputMode="numeric" className={inputCls} /></Field>
          <Field label="Paga pela conta" htmlFor="c-acc" className="col-span-2"><select id="c-acc" name="paymentAccountId" className={inputCls}><option value="">Escolher na hora</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <div className="col-span-2 flex items-end lg:col-span-4"><SubmitButton>Cadastrar cartão</SubmitButton></div>
        </ActionForm>
        <p className="mt-3 text-xs text-slate-500">Nunca guardamos o número completo do cartão, só os 4 últimos dígitos se você quiser identificar.</p>
      </Card>
    </div>
  );
}
