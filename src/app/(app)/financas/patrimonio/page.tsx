import { Camera, Landmark, PiggyBank, Trash2, Wallet } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { netWorth } from "@/server/domain/finance/wealth";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { NetWorthChart } from "@/components/finance/radar-charts";
import { EmptyState, Field, Money, Stat, Tag, inputCls } from "@/components/finance/ui";
import { dateOnly } from "@/lib/tz";
import { money } from "@/lib/format";
import { createAssetAction, createDebtAction, createInvestmentAction, deleteWealthItemAction, payDebtAction, snapshotNetWorthAction, updateInvestmentAction } from "../actions";

export const metadata = { title: "Patrimônio" };
export const dynamic = "force-dynamic";

const INV = { FIXED_INCOME: "Renda fixa", STOCKS: "Ações", FUNDS: "Fundos", REAL_ESTATE_FUNDS: "FIIs", CRYPTO: "Cripto", PENSION: "Previdência", OTHER: "Outro" } as const;
const ASSET = { REAL_ESTATE: "Imóvel", VEHICLE: "Veículo", EQUIPMENT: "Equipamento", BUSINESS_EQUITY: "Participação em empresa", OTHER: "Outro" } as const;

export default async function Patrimonio() {
  const { userId, today } = await currentUser();
  const [nw, investments, assets, debts, accounts, snaps] = await Promise.all([
    netWorth(userId),
    db.investment.findMany({ where: { userId, isActive: true }, orderBy: { createdAt: "asc" } }),
    db.asset.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    db.debt.findMany({ where: { userId, status: { not: "PAID_OFF" } }, orderBy: { createdAt: "asc" } }),
    db.financialAccount.findMany({ where: { userId, isActive: true }, select: { id: true, name: true } }),
    db.netWorthSnapshot.findMany({ where: { userId }, orderBy: { month: "asc" }, take: 24 }),
  ]);
  const thisMonth = snaps.find((s) => dateOnly(s.month).slice(0, 7) === today.slice(0, 7));

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Patrimônio líquido" value={nw.netWorth} tone={nw.netWorth >= 0 ? "in" : "out"} />
        <Stat label="Dinheiro em contas" value={nw.cash} />
        <Stat label="Investimentos" value={nw.investments} />
        <Stat label="Bens" value={nw.assets} />
        <Stat label="Dívidas" value={nw.debts} tone={nw.debts > 0 ? "out" : undefined} />
      </section>

      <Card title="Evolução mês a mês" action={
        <form action={snapshotNetWorthAction}><ConfirmSubmit className="border border-line text-slate-300 hover:border-neon/40 hover:text-white"><Camera className="size-3.5" />{thisMonth ? "Atualizar foto do mês" : "Registrar foto do mês"}</ConfirmSubmit></form>
      }>
        {snaps.length < 2 ? <EmptyState>{snaps.length === 0 ? "Registre a foto do mês para começar o histórico." : "Já tem a foto deste mês. O gráfico aparece a partir do segundo mês."} A partir da Etapa 9 isso acontece sozinho no fim de cada mês.</EmptyState>
          : <NetWorthChart data={snaps.map((s) => ({ ym: dateOnly(s.month).slice(0, 7), netWorth: Number(s.netWorth) }))} />}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Investimentos" icon={<PiggyBank className="size-4" />}>
          {investments.length === 0 ? <EmptyState>Nenhum investimento cadastrado.</EmptyState> : (
            <ul className="divide-y divide-line">
              {investments.map((i) => {
                const gain = Number(i.currentValue) - Number(i.investedAmount);
                return (
                  <li key={i.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="flex-1 text-slate-100">{i.name}</span><Tag>{INV[i.type]}</Tag>{i.isDemo && <Tag tone="amber">demo</Tag>}
                      <Money value={Number(i.currentValue)} className="text-white" />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">Aplicado {money(Number(i.investedAmount))} · <span className={gain >= 0 ? "text-emerald-300" : "text-rose-300"}>{gain >= 0 ? "+" : "−"}{money(Math.abs(gain))}</span>{i.institution ? ` · ${i.institution}` : ""}</p>
                    <div className="mt-2 flex flex-wrap items-start gap-1.5">
                      <ActionForm action={updateInvestmentAction} className="flex flex-wrap items-center gap-1.5">
                        <input type="hidden" name="id" value={i.id} />
                        <input name="value" inputMode="decimal" placeholder="Valor atual" aria-label={`Valor atual de ${i.name}`} className={`${inputCls} h-8 w-32 text-xs`} />
                        <SubmitButton size="sm" variant="ghost">Atualizar valor</SubmitButton>
                      </ActionForm>
                      <form action={deleteWealthItemAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="kind" value="investment" />
                        <ConfirmSubmit title="Encerrar investimento" message={`Encerrar "${i.name}"? Ele sai do patrimônio (o histórico fica guardado).`} className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <ActionForm action={createInvestmentAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
            <Field label="Nome" htmlFor="i-name" className="col-span-2"><input id="i-name" name="name" required maxLength={120} placeholder="Ex.: CDB Banco X" className={inputCls} /></Field>
            <Field label="Tipo" htmlFor="i-type"><select id="i-type" name="type" className={inputCls}>{Object.entries(INV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Instituição" htmlFor="i-inst"><input id="i-inst" name="institution" maxLength={80} className={inputCls} /></Field>
            <Field label="Valor aplicado" htmlFor="i-inv"><input id="i-inv" name="invested" required inputMode="decimal" className={inputCls} /></Field>
            <Field label="Valor atual (se diferente)" htmlFor="i-cur"><input id="i-cur" name="current" inputMode="decimal" className={inputCls} /></Field>
            <div className="col-span-2"><SubmitButton size="sm">Adicionar investimento</SubmitButton></div>
          </ActionForm>
        </Card>

        <div className="space-y-6">
          <Card title="Dívidas" icon={<Landmark className="size-4" />}>
            {debts.length === 0 ? <EmptyState>Nenhuma dívida ativa.</EmptyState> : (
              <ul className="divide-y divide-line">
                {debts.map((d) => {
                  const paidPct = Number(d.originalAmount) > 0 ? Math.round((1 - Number(d.outstanding) / Number(d.originalAmount)) * 100) : 0;
                  return (
                    <li key={d.id} className="py-3">
                      <div className="flex items-center gap-2 text-sm"><span className="flex-1 text-slate-100">{d.creditor}</span>{d.scope === "BUSINESS" && <Tag tone="cyan">empresa</Tag>}{d.isDemo && <Tag tone="amber">demo</Tag>}<Money value={Number(d.outstanding)} className="text-rose-200" /></div>
                      <p className="mt-0.5 text-xs text-slate-500">{paidPct}% quitado{d.installmentAmount ? ` · parcela ${money(Number(d.installmentAmount))}` : ""}{d.installmentsLeft ? ` · ${d.installmentsLeft} restantes` : ""}{Number(d.monthlyInterest) > 0 ? ` · juros ${Number(d.monthlyInterest).toLocaleString("pt-BR")}% a.m.` : ""}</p>
                      <div className="mt-1 h-1.5 rounded-full bg-white/5"><div className="h-1.5 rounded-full bg-emerald-400" style={{ width: `${Math.max(0, paidPct)}%` }} /></div>
                      <ActionForm action={payDebtAction} className="mt-2 flex flex-wrap items-center gap-1.5">
                        <input type="hidden" name="id" value={d.id} />
                        <input name="amount" required inputMode="decimal" defaultValue={d.installmentAmount ? Number(d.installmentAmount).toFixed(2).replace(".", ",") : ""} placeholder="Valor pago" aria-label="Valor pago" className={`${inputCls} h-8 w-28 text-xs`} />
                        <select name="accountId" defaultValue={accounts[0]?.id ?? ""} aria-label="Conta" className={`${inputCls} h-8 w-auto text-xs`}><option value="">Só abater (sem lançar)</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                        <ConfirmSubmit message="Registrar este pagamento da dívida? Se escolheu uma conta, o valor sai do saldo dela." className="border border-emerald-400/30 bg-emerald-500/10 text-emerald-200">Registrar pagamento</ConfirmSubmit>
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
            )}
            <ActionForm action={createDebtAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
              <Field label="Credor" htmlFor="d-cred" className="col-span-2"><input id="d-cred" name="creditor" required maxLength={120} placeholder="Ex.: Financiamento do carro" className={inputCls} /></Field>
              <Field label="Saldo devedor" htmlFor="d-out"><input id="d-out" name="outstanding" required inputMode="decimal" className={inputCls} /></Field>
              <Field label="Valor original" htmlFor="d-orig"><input id="d-orig" name="original" inputMode="decimal" className={inputCls} /></Field>
              <Field label="Parcela" htmlFor="d-inst"><input id="d-inst" name="installment" inputMode="decimal" className={inputCls} /></Field>
              <Field label="Parcelas restantes" htmlFor="d-left"><input id="d-left" name="left" type="number" min={0} className={inputCls} /></Field>
              <Field label="Juros % ao mês" htmlFor="d-int"><input id="d-int" name="interest" inputMode="decimal" className={inputCls} /></Field>
              <Field label="Vence dia" htmlFor="d-day"><input id="d-day" name="dueDay" type="number" min={1} max={31} className={inputCls} /></Field>
              <Field label="Centro de custo" htmlFor="d-scope"><select id="d-scope" name="scope" className={inputCls}><option value="PERSONAL">Pessoal</option><option value="BUSINESS">Empresarial</option></select></Field>
              <div className="col-span-2"><SubmitButton size="sm">Adicionar dívida</SubmitButton></div>
            </ActionForm>
          </Card>

          <Card title="Bens" icon={<Wallet className="size-4" />}>
            {assets.length === 0 ? <EmptyState>Nenhum bem cadastrado.</EmptyState> : (
              <ul className="divide-y divide-line">
                {assets.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 py-2.5 text-sm">
                    <span className="flex-1 text-slate-100">{a.name}</span><Tag>{ASSET[a.type]}</Tag><Money value={Number(a.currentValue)} />
                    <form action={deleteWealthItemAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="kind" value="asset" />
                      <ConfirmSubmit title="Remover bem" message={`Remover "${a.name}" do patrimônio?`} className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form>
                  </li>
                ))}
              </ul>
            )}
            <ActionForm action={createAssetAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
              <Field label="Nome" htmlFor="a-name" className="col-span-2"><input id="a-name" name="name" required maxLength={120} placeholder="Ex.: Carro" className={inputCls} /></Field>
              <Field label="Tipo" htmlFor="a-type"><select id="a-type" name="type" className={inputCls}>{Object.entries(ASSET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Valor atual" htmlFor="a-val"><input id="a-val" name="value" required inputMode="decimal" className={inputCls} /></Field>
              <div className="col-span-2"><SubmitButton size="sm">Adicionar bem</SubmitButton></div>
            </ActionForm>
          </Card>
        </div>
      </div>
    </div>
  );
}
