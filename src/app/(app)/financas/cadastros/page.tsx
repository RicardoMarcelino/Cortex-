import Link from "next/link";
import { Archive, Banknote, Tags } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { accountBalances } from "@/server/domain/finance/accounts";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Field, Money, Tag, inputCls } from "@/components/finance/ui";
import { archiveCategoryAction, createAccountAction, createCategoryAction, toggleAccountAction } from "../actions";

export const metadata = { title: "Contas e categorias" };
export const dynamic = "force-dynamic";

const TYPES = { CHECKING: "Conta corrente", SAVINGS: "Poupança", WALLET: "Carteira / dinheiro", INVESTMENT: "Conta investimento", BUSINESS: "Conta empresa (PJ)", OTHER: "Outra" } as const;

export default async function Cadastros() {
  const { userId, today } = await currentUser();
  const [accounts, categories] = await Promise.all([
    accountBalances(userId),
    db.category.findMany({ where: { userId }, orderBy: [{ isArchived: "asc" }, { kind: "asc" }, { name: "asc" }] }),
  ]);
  const total = accounts.filter((a) => a.isActive).reduce((s, a) => s + a.balance, 0);

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title="Contas bancárias e carteiras" icon={<Banknote className="size-4" />} action={<span className="text-xs text-slate-400">Total <Money value={total} className="text-white" /></span>}>
        {accounts.length === 0 ? <EmptyState>Nenhuma conta ainda. Cadastre a primeira com o saldo de hoje.</EmptyState> : (
          <ul className="divide-y divide-line">
            {accounts.map((a) => (
              <li key={a.id} className={`flex flex-wrap items-center gap-2 py-3 ${a.isActive ? "" : "opacity-50"}`}>
                <span className="min-w-0 flex-1">
                  <Link href={`/financas?conta=acc:${a.id}`} className="block truncate text-sm text-slate-100 hover:text-neon">{a.name}</Link>
                  <span className="text-xs text-slate-500">{TYPES[a.type as keyof typeof TYPES] ?? a.type}{a.institution ? ` · ${a.institution}` : ""}</span>
                </span>
                {a.isDemo && <Tag tone="amber">demo</Tag>}
                <Money value={a.balance} className={a.balance < 0 ? "text-rose-300" : "text-white"} />
                <form action={toggleAccountAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="active" value={a.isActive ? "0" : "1"} />
                  <ConfirmSubmit title={a.isActive ? "Arquivar conta" : "Reativar conta"} message={a.isActive ? `Arquivar "${a.name}"? Os lançamentos continuam guardados.` : undefined} className="text-slate-500 hover:text-white"><Archive className="size-3.5" /></ConfirmSubmit></form>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={createAccountAction} resetOnSuccess className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
          <Field label="Nome" htmlFor="a-name" className="col-span-2"><input id="a-name" name="name" required maxLength={80} placeholder="Ex.: Itaú corrente" className={inputCls} /></Field>
          <Field label="Tipo" htmlFor="a-type"><select id="a-type" name="type" className={inputCls}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Banco" htmlFor="a-inst"><input id="a-inst" name="institution" maxLength={80} className={inputCls} /></Field>
          <Field label="Saldo em" htmlFor="a-date"><input id="a-date" name="openingDate" type="date" defaultValue={today} className={inputCls} /></Field>
          <Field label="Saldo nessa data (R$)" htmlFor="a-bal"><input id="a-bal" name="openingBalance" inputMode="decimal" placeholder="0,00 (pode ser negativo)" className={inputCls} /></Field>
          <Field label="Centro de custo" htmlFor="a-scope"><select id="a-scope" name="scope" className={inputCls}><option value="PERSONAL">Pessoal</option><option value="BUSINESS">Empresarial</option></select></Field>
          <div className="col-span-2"><SubmitButton size="sm">Cadastrar conta</SubmitButton></div>
        </ActionForm>
        <p className="mt-2 text-[11px] text-slate-500">O saldo é sempre calculado: saldo inicial + receitas pagas − despesas pagas ± transferências − faturas pagas. Nunca é digitado à mão depois.</p>
      </Card>

      <Card title="Categorias" icon={<Tags className="size-4" />}>
        {(["EXPENSE", "INCOME"] as const).map((kind) => (
          <section key={kind} className="mb-4">
            <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">{kind === "EXPENSE" ? "Despesas" : "Receitas"}</h3>
            <ul className="flex flex-wrap gap-1.5">
              {categories.filter((c) => c.kind === kind).map((c) => (
                <li key={c.id} className={`flex items-center gap-1.5 rounded-full border border-line py-1 pl-2.5 pr-1 text-xs ${c.isArchived ? "opacity-40" : "text-slate-200"}`}>
                  <span className="size-2 rounded-full" style={{ background: c.color }} />{c.name}
                  <form action={archiveCategoryAction}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="archived" value={c.isArchived ? "0" : "1"} />
                    <ConfirmSubmit title={c.isArchived ? "Reativar" : "Arquivar"} className="px-1.5 py-0.5 text-[10px] text-slate-500 hover:text-white">{c.isArchived ? "reativar" : "×"}</ConfirmSubmit></form>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <ActionForm action={createCategoryAction} resetOnSuccess className="grid grid-cols-[1fr_auto_auto] items-end gap-2 border-t border-line pt-4">
          <Field label="Nova categoria" htmlFor="c-name"><input id="c-name" name="name" required maxLength={60} className={inputCls} /></Field>
          <Field label="Tipo" htmlFor="c-kind"><select id="c-kind" name="kind" className={inputCls}><option value="EXPENSE">Despesa</option><option value="INCOME">Receita</option></select></Field>
          <Field label="Cor" htmlFor="c-color"><input id="c-color" name="color" type="color" defaultValue="#22d3ee" className="h-10 w-12 cursor-pointer rounded-xl border border-line bg-transparent" /></Field>
          <div className="col-span-3"><SubmitButton size="sm">Criar categoria</SubmitButton></div>
        </ActionForm>
        <p className="mt-2 text-[11px] text-slate-500">Arquivar esconde a categoria dos formulários sem apagar o histórico. Os cartões ficam em <Link className="text-neon" href="/financas/cartoes">Cartões</Link>.</p>
      </Card>
    </div>
  );
}
