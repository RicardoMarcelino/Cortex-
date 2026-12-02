import Link from "next/link";
import { AlertTriangle, Repeat, TrendingUp } from "lucide-react";
import { currentUser } from "@/server/session-user";
import { radar } from "@/server/domain/finance/radar";
import { db } from "@/server/db";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { CategoryPie, MonthsChart, NetWorthChart, ProjectionChart, ScopeChart } from "@/components/finance/radar-charts";
import { EmptyState, Money, Stat, Tag } from "@/components/finance/ui";
import { MonthNav } from "@/components/finance/month-nav";
import { monthLabel, monthParam } from "@/lib/finance/month-param";
import { dateBR, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { recurringToBillAction } from "../actions";

export const metadata = { title: "Radar Financeiro" };
export const dynamic = "force-dynamic";

export default async function Radar({ searchParams }: { searchParams: Promise<{ mes?: string; h?: string }> }) {
  const sp = await searchParams;
  const { userId, today } = await currentUser();
  const ym = monthParam(sp.mes, today);
  const horizon = sp.h === "6" ? 6 : 3;
  const [r, cats, bills] = await Promise.all([
    radar(userId, ym, horizon),
    db.category.findMany({ where: { userId, kind: "EXPENSE" }, select: { id: true, name: true } }),
    db.bill.findMany({ where: { userId, deletedAt: null, recurringRuleId: { not: null } }, select: { description: true } }),
  ]);
  const cur = r.months.at(-1)!;
  const billNames = new Set(bills.map((b) => b.description.toLowerCase()));
  const negative = r.projection.find((p) => p.balance < 0);

  if (!r.hasData) {
    return (
      <Card title="Radar Financeiro">
        <EmptyState>O Radar analisa seus lançamentos reais. Registre receitas e despesas (ou importe um extrato) e ele mostra para onde o dinheiro está indo, o que aumentou e a projeção dos próximos meses.</EmptyState>
        <p className="mt-3 text-center text-sm"><Link className="text-neon" href="/financas">Fazer o primeiro lançamento</Link> · <Link className="text-neon" href="/financas/importar">Importar extrato</Link></p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav ym={ym} base="/financas/radar" extra={`&h=${horizon}`} />
        <p className="text-xs text-slate-500">Calculado só com seus lançamentos. Nada é estimado sem base.</p>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Receitas · ${monthLabel(ym)}`} value={cur.income} tone="in" />
        <Stat label="Despesas" value={cur.expense} tone="out" />
        <Stat label="Resultado do mês" value={cur.margin} tone={cur.margin >= 0 ? "in" : "out"} />
        <Stat label="Despesa média (6 meses)" value={r.months.reduce((a, m) => a + m.expense, 0) / r.months.length} sub={cur.income > 0 ? `margem do mês: ${Math.round((cur.margin / cur.income) * 100)}%` : "sem receita no mês"} />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Últimos 6 meses" className="xl:col-span-2"><MonthsChart data={r.months} /></Card>
        <Card title="Para onde foi o dinheiro">
          {r.categories.length === 0 ? <EmptyState>Sem despesas neste mês.</EmptyState> : (
            <>
              <CategoryPie data={r.categories} />
              <ul className="mt-2 space-y-1.5">
                {r.categories.slice(0, 6).map((c) => (
                  <li key={c.name} className="flex items-center gap-2 text-sm">
                    <span className="size-2.5 rounded-full" style={{ background: c.color }} />
                    <span className="min-w-0 flex-1 truncate text-slate-300" title={c.name}>{c.name}</span>
                    <span className="text-xs text-slate-500">{Math.round(c.share)}%</span>
                    <Money value={c.current} className="shrink-0 text-right text-xs" />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card title="O que aumentou" icon={<TrendingUp className="size-4" />}>
          {r.increased.length === 0 ? <EmptyState>Nenhuma categoria subiu 15% ou mais contra a média dos 3 meses anteriores.</EmptyState> : (
            <ul className="divide-y divide-line">
              {r.increased.map((c) => (
                <li key={c.name} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex-1 text-slate-200">{c.name}</span>
                  <span className="text-xs text-slate-500">média {money(c.average)}</span>
                  <Money value={c.current} className="w-24 text-right" />
                  <Tag tone="red">+{Math.round(c.pct ?? 0)}%</Tag>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Maiores despesas do mês">
          {r.topExpenses.length === 0 ? <EmptyState>Sem despesas neste mês.</EmptyState> : (
            <ul className="divide-y divide-line">
              {r.topExpenses.map((t, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="w-12 text-xs text-slate-500">{dateBR(t.date)}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-200">{t.description}</span>
                  <span className="hidden text-xs text-slate-500 sm:block">{t.category ?? "Sem categoria"}</span>
                  <Money value={t.amount} className="w-24 text-right" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Despesas recorrentes e assinaturas" icon={<Repeat className="size-4" />}>
        {r.recurring.length === 0 ? <EmptyState>Nenhuma despesa repetida em 3 meses ou mais (parcelas não contam).</EmptyState> : (
          <ul className="divide-y divide-line">
            {r.recurring.map((x) => {
              const exists = billNames.has(x.label.toLowerCase());
              const catId = cats.find((c) => c.name === x.category)?.id ?? "";
              return (
                <li key={x.key} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-slate-200">{x.label}</span>
                    <span className="text-xs text-slate-500">{x.months} meses · média {money(x.average)} · último em {dateBR(x.lastDate)}</span>
                  </span>
                  {x.subscription && <Tag tone="cyan">assinatura</Tag>}
                  <Money value={x.last} className="w-24 text-right" />
                  {exists ? <Tag tone="green">já é conta mensal</Tag> : (
                    <form action={recurringToBillAction}>
                      <input type="hidden" name="description" value={x.label} /><input type="hidden" name="amount" value={x.last} />
                      <input type="hidden" name="lastDate" value={x.lastDate} /><input type="hidden" name="categoryId" value={catId} />
                      <ConfirmSubmit message={`Criar conta mensal "${x.label}" de ${money(x.last)}, com lembrete de vencimento?`} className="border border-line text-slate-300 hover:border-neon/40 hover:text-ink">Virar conta mensal</ConfirmSubmit>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card title="Pessoal x empresarial"><ScopeChart data={r.months} /></Card>
        <Card title="Projeção de caixa" action={
          <span className="flex gap-1">{[3, 6].map((h) => <Link key={h} href={`/financas/radar?mes=${ym}&h=${h}`} className={cn("rounded-lg border px-2 py-1 text-xs", horizon === h ? "border-neon/40 text-ink" : "border-line text-slate-500")}>{h} meses</Link>)}</span>
        }>
          {negative && <p className="mb-3 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100"><AlertTriangle className="size-4" />No ritmo atual o saldo fica negativo em {monthLabel(negative.ym)}.</p>}
          <ProjectionChart data={r.projection} />
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-xs">
              <thead><tr className="text-left text-slate-500"><th className="py-1">Mês</th><th className="text-right">Receita média</th><th className="text-right">Gasto variável</th><th className="text-right">Compromissos</th><th className="text-right">Saldo</th></tr></thead>
              <tbody className="divide-y divide-line">
                {r.projection.map((p) => (
                  <tr key={p.ym}><td className="py-1.5 text-slate-300">{monthLabel(p.ym)}</td><td className="text-right"><Money value={p.income + p.committedIncome} /></td><td className="text-right"><Money value={p.variableExpense} /></td><td className="text-right"><Money value={p.committedExpense} /></td><td className={cn("text-right font-semibold", p.balance < 0 ? "text-rose-300" : "text-ink")}><Money value={p.balance} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Base: saldo de hoje {money(r.projectionBase.startBalance)} + média de {r.projectionBase.monthsUsed} mês(es) completos (receita {money(r.projectionBase.avgIncome)}, gasto variável {money(r.projectionBase.avgVariableExpense)}) + parcelas, faturas e contas já agendadas.</p>
        </Card>
      </div>

      {r.netWorthHistory.length > 1 && <Card title="Evolução do patrimônio"><NetWorthChart data={r.netWorthHistory} /></Card>}
    </div>
  );
}
