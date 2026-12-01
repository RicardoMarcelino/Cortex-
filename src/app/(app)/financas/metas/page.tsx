import { Copy, Target } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { MonthNav } from "@/components/finance/month-nav";
import { EmptyState, Field, Money, Tag, inputCls } from "@/components/finance/ui";
import { monthLabel, monthParam } from "@/lib/finance/month-param";
import { ymAdd } from "@/lib/finance/dates";
import { dateOnly, diffDays } from "@/lib/tz";
import { dateBR, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { contributeGoalAction, copyBudgetAction, createGoalAction, saveBudgetAction } from "../actions";

export const metadata = { title: "Metas e planejamento" };
export const dynamic = "force-dynamic";

type Spent = { category_id: string; total: string };

export default async function Metas({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const sp = await searchParams;
  const { userId, today } = await currentUser();
  const ym = monthParam(sp.mes, today);
  const start = new Date(`${ym}-01`); const end = new Date(`${ymAdd(ym, 1)}-01`);
  const [goals, cats, budgets, prevCount, spent] = await Promise.all([
    db.financialGoal.findMany({ where: { userId }, orderBy: [{ achievedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }], include: { contributions: { orderBy: { date: "desc" }, take: 3 } } }),
    db.category.findMany({ where: { userId, kind: "EXPENSE", isArchived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, color: true } }),
    db.budget.findMany({ where: { userId, month: start } }),
    db.budget.count({ where: { userId, month: new Date(`${ymAdd(ym, -1)}-01`) } }),
    // gasto por categoria no mês (competência: compras no cartão contam na data da compra)
    db.$queryRaw<Spent[]>`SELECT category_id, SUM(amount)::text AS total FROM transactions
      WHERE user_id = ${userId} AND deleted_at IS NULL AND type = 'EXPENSE' AND category_id IS NOT NULL AND date >= ${start} AND date < ${end}
      GROUP BY category_id`,
  ]);
  const planned = new Map(budgets.map((b) => [b.categoryId, Number(b.amount)]));
  const used = new Map(spent.map((s) => [s.category_id, Number(s.total)]));
  const totalPlanned = [...planned.values()].reduce((a, b) => a + b, 0);
  const totalUsed = cats.filter((c) => planned.has(c.id)).reduce((a, c) => a + (used.get(c.id) ?? 0), 0);

  return (
    <div className="space-y-6">
      <Card title="Metas financeiras" icon={<Target className="size-4" />}>
        {goals.length === 0 ? <EmptyState>Nenhuma meta ainda. Ex.: reserva de emergência, viagem, entrada do apartamento.</EmptyState> : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {goals.map((g) => {
              const cur = Number(g.currentAmount); const target = Number(g.targetAmount);
              const pct = target > 0 ? Math.min(100, Math.round((cur / target) * 100)) : 0;
              const due = g.targetDate ? dateOnly(g.targetDate) : null;
              const monthsLeft = due ? Math.max(1, Math.ceil(diffDays(today, due) / 30)) : null;
              const perMonth = monthsLeft && cur < target ? (target - cur) / monthsLeft : null;
              return (
                <li key={g.id} className="rounded-2xl border border-line p-4">
                  <div className="flex items-center gap-2"><span className="flex-1 font-medium text-white">{g.name}</span>{g.achievedAt && <Tag tone="green">atingida</Tag>}{g.isDemo && <Tag tone="amber">demo</Tag>}</div>
                  <p className="mt-1 text-sm"><Money value={cur} className="text-white" /> <span className="text-slate-500">de {money(target)} · {pct}%</span></p>
                  <div className="mt-2 h-2 rounded-full bg-white/5"><div className={cn("h-2 rounded-full", g.achievedAt ? "bg-emerald-400" : "bg-neon")} style={{ width: `${pct}%` }} /></div>
                  <p className="mt-2 text-xs text-slate-500">{due ? `Prazo ${dateBR(due, { day: "2-digit", month: "short", year: "numeric" })}` : "Sem prazo"}{perMonth ? ` · guardar ${money(perMonth)}/mês para chegar lá` : ""}</p>
                  {!g.achievedAt && (
                    <ActionForm action={contributeGoalAction} resetOnSuccess className="mt-3 flex flex-wrap items-center gap-1.5">
                      <input type="hidden" name="id" value={g.id} />
                      <input name="amount" required inputMode="decimal" placeholder="Valor do aporte" aria-label={`Aporte em ${g.name}`} className={`${inputCls} h-8 w-36 text-xs`} />
                      <SubmitButton size="sm" variant="ghost">Registrar aporte</SubmitButton>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <ActionForm action={createGoalAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 lg:grid-cols-4">
          <Field label="Nome da meta" htmlFor="g-name" className="col-span-2"><input id="g-name" name="name" required maxLength={120} placeholder="Ex.: Reserva de emergência" className={inputCls} /></Field>
          <Field label="Valor-alvo" htmlFor="g-target"><input id="g-target" name="target" required inputMode="decimal" className={inputCls} /></Field>
          <Field label="Prazo (opcional)" htmlFor="g-date"><input id="g-date" name="targetDate" type="date" className={inputCls} /></Field>
          <div className="col-span-2"><SubmitButton size="sm">Criar meta</SubmitButton></div>
        </ActionForm>
        <p className="mt-2 text-[11px] text-slate-500">Aporte registra quanto você separou para a meta. Para mover dinheiro entre contas, use uma transferência em Lançamentos.</p>
      </Card>

      <Card title={`Planejamento mensal · ${monthLabel(ym)}`} action={<MonthNav ym={ym} base="/financas/metas" />}>
        <p className="mb-3 text-sm text-slate-400">Defina quanto pretende gastar por categoria. Total planejado <b className="text-white">{money(totalPlanned)}</b> · gasto nessas categorias <b className={totalUsed > totalPlanned && totalPlanned > 0 ? "text-rose-300" : "text-white"}>{money(totalUsed)}</b></p>
        {budgets.length === 0 && prevCount > 0 && (
          <form action={copyBudgetAction} className="mb-3"><input type="hidden" name="month" value={ym} /><input type="hidden" name="from" value={ymAdd(ym, -1)} />
            <ConfirmSubmit className="border border-line text-slate-300 hover:border-neon/40"><Copy className="size-3.5" />Copiar planejamento de {monthLabel(ymAdd(ym, -1))}</ConfirmSubmit></form>
        )}
        <ActionForm action={saveBudgetAction}>
          <input type="hidden" name="month" value={ym} />
          <ul className="divide-y divide-line">
            {cats.map((c) => {
              const p = planned.get(c.id); const u = used.get(c.id) ?? 0;
              const pct = p ? Math.round((u / p) * 100) : null;
              return (
                <li key={c.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2.5 sm:grid-cols-[1fr_9rem_8rem]">
                  <span className="flex items-center gap-2 text-sm text-slate-200"><span className="size-2.5 rounded-full" style={{ background: c.color }} />{c.name}</span>
                  <input name={`b-${c.id}`} defaultValue={p ? p.toFixed(2).replace(".", ",") : ""} inputMode="decimal" placeholder="—" aria-label={`Planejado para ${c.name}`} className={`${inputCls} h-8 text-right text-xs`} />
                  <span className="col-span-2 text-xs sm:col-span-1 sm:text-right">
                    <Money value={u} className={cn(pct !== null && pct > 100 ? "text-rose-300" : "text-slate-400")} />
                    {pct !== null && <span className={cn("ml-1", pct > 100 ? "text-rose-300" : pct > 80 ? "text-amber-300" : "text-slate-500")}>({pct}%)</span>}
                  </span>
                  {p ? <div className="col-span-2 h-1 rounded-full bg-white/5 sm:col-span-3"><div className={cn("h-1 rounded-full", (pct ?? 0) > 100 ? "bg-rose-400" : (pct ?? 0) > 80 ? "bg-amber-400" : "bg-neon")} style={{ width: `${Math.min(100, pct ?? 0)}%` }} /></div> : null}
                </li>
              );
            })}
          </ul>
          <div className="mt-4"><SubmitButton>Salvar planejamento</SubmitButton></div>
        </ActionForm>
      </Card>
    </div>
  );
}
