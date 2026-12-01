import { CalendarClock, Check, Repeat, Trash2 } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { financeOptions } from "@/server/domain/finance/options";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Field, Money, Stat, Tag, inputCls } from "@/components/finance/ui";
import { dateOnly, diffDays, addDays } from "@/lib/tz";
import { dateBR, money } from "@/lib/format";
import { createBillAction, payBillAction, trashBillAction } from "../actions";

export const metadata = { title: "Contas a pagar" };
export const dynamic = "force-dynamic";

export default async function ContasAPagar() {
  const { userId, today } = await currentUser();
  const [options, open, paid] = await Promise.all([
    financeOptions(userId),
    db.bill.findMany({ where: { userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] } }, include: { category: { select: { name: true } }, project: { select: { name: true } } }, orderBy: { dueDate: "asc" } }),
    db.bill.findMany({ where: { userId, deletedAt: null, status: "PAID" }, include: { account: { select: { name: true } } }, orderBy: { paidAt: "desc" }, take: 10 }),
  ]);
  const overdue = open.filter((b) => dateOnly(b.dueDate) < today);
  const week = open.filter((b) => { const d = dateOnly(b.dueDate); return d >= today && d <= addDays(today, 7); });
  const sum = (l: typeof open) => l.reduce((s, b) => s + Number(b.amount), 0);
  const expenseCats = options.categories.filter((c) => c.kind === "EXPENSE");

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Vencidas" value={sum(overdue)} tone={overdue.length ? "out" : undefined} sub={`${overdue.length} conta(s)`} />
        <Stat label="Próximos 7 dias" value={sum(week)} sub={`${week.length} conta(s)`} />
        <Stat label="Total em aberto" value={sum(open)} sub={`${open.length} conta(s)`} />
      </section>

      <Card title="Nova conta a pagar" icon={<CalendarClock className="size-4" />}>
        <ActionForm action={createBillAction} resetOnSuccess className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Descrição" htmlFor="b-desc" className="sm:col-span-2"><input id="b-desc" name="description" required maxLength={200} placeholder="Ex.: Aluguel" className={inputCls} /></Field>
          <Field label="Valor (R$)" htmlFor="b-amount"><input id="b-amount" name="amount" required inputMode="decimal" placeholder="1.800,00" className={inputCls} /></Field>
          <Field label="Vencimento" htmlFor="b-due"><input id="b-due" name="dueDate" type="date" required defaultValue={today} className={inputCls} /></Field>
          <Field label="Categoria" htmlFor="b-cat"><select id="b-cat" name="categoryId" className={inputCls}><option value="">Sem categoria</option>{expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Pagar pela conta" htmlFor="b-acc"><select id="b-acc" name="accountId" className={inputCls}><option value="">Escolher na hora</option>{options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>
          <Field label="Projeto (opcional)" htmlFor="b-proj"><select id="b-proj" name="projectId" className={inputCls}><option value="">Nenhum</option>{options.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Lembrar antes (dias)" htmlFor="b-rem"><input id="b-rem" name="reminder" type="number" min={0} max={30} defaultValue={2} className={inputCls} /></Field>
          <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2"><input type="checkbox" name="repeat" className="size-4 accent-cyan-400" />Repete todo mês (cria a próxima automaticamente ao pagar)</label>
          <div className="sm:col-span-2 lg:col-span-2 lg:text-right"><SubmitButton>Cadastrar conta</SubmitButton></div>
        </ActionForm>
      </Card>

      <Card title="Em aberto">
        {open.length === 0 ? <EmptyState>Nenhuma conta em aberto.</EmptyState> : (
          <ul className="divide-y divide-line">
            {open.map((b) => {
              const due = dateOnly(b.dueDate); const d = diffDays(today, due);
              const tone = d < 0 ? "red" : d <= 3 ? "amber" : "slate";
              const label = d < 0 ? `vencida há ${-d} dia(s)` : d === 0 ? "vence hoje" : d === 1 ? "vence amanhã" : `em ${d} dias`;
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm text-slate-100">{b.description}{b.recurringRuleId && <Repeat className="size-3.5 text-slate-500" aria-label="mensal" />}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">{dateBR(due)} · {b.category?.name ?? "Sem categoria"}<Tag tone={tone}>{label}</Tag>{b.project && <Tag tone="cyan">{b.project.name}</Tag>}{b.isDemo && <Tag tone="amber">demo</Tag>}</span>
                  </span>
                  <Money value={Number(b.amount)} className="text-sm text-white" />
                  <form action={payBillAction} className="flex flex-wrap items-center gap-1.5">
                    <input type="hidden" name="id" value={b.id} />
                    <select name="accountId" defaultValue={b.accountId ?? options.accounts[0]?.id ?? ""} aria-label="Conta do pagamento" className={`${inputCls} h-8 w-auto text-xs`}>
                      <option value="">Sem conta</option>{options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                    <input type="date" name="paidOn" defaultValue={today} aria-label="Data do pagamento" className={`${inputCls} h-8 w-auto text-xs`} />
                    <ConfirmSubmit message={`Confirmar pagamento de "${b.description}" (${money(Number(b.amount))})? Isso lança a despesa e baixa do saldo da conta escolhida.`} className="border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"><Check className="size-3.5" />Paguei</ConfirmSubmit>
                  </form>
                  <form action={trashBillAction} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={b.id} />
                    <ConfirmSubmit title="Excluir esta conta" message={`Excluir "${b.description}"?`} className="text-slate-400 hover:bg-rose-500/10 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit>
                    {b.recurringRuleId && <ConfirmSubmit name="stop" value="1" title="Excluir e parar de repetir" message={`Excluir "${b.description}" e PARAR de gerar as próximas?`} className="text-[10px] text-slate-500 hover:text-rose-300">parar</ConfirmSubmit>}
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="Pagas recentemente">
        {paid.length === 0 ? <EmptyState>Nenhuma conta paga ainda.</EmptyState> : (
          <ul className="divide-y divide-line">
            {paid.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-300">{b.description}</span>
                <span className="text-xs text-slate-500">{b.paidAt ? dateBR(dateOnly(b.paidAt)) : ""} · {b.account?.name ?? "sem conta"}</span>
                <Money value={Number(b.amount)} className="w-28 text-right text-slate-400" />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
