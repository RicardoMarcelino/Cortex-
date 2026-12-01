"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveTransactionAction } from "@/app/(app)/financas/actions";
import type { FormState } from "@/app/(app)/actions";
import { parseQuickEntry } from "@/lib/finance/quick-entry";
import { suggestCategory } from "@/lib/finance/categorize";
import { Field, inputCls } from "./ui";

export type Options = {
  accounts: { id: string; name: string }[];
  cards: { id: string; name: string }[];
  categories: { id: string; name: string; kind: string }[];
  projects: { id: string; name: string }[];
};

export type TxDefaults = {
  id?: string; type?: "INCOME" | "EXPENSE" | "TRANSFER"; description?: string; amount?: string; date?: string; status?: "PAID" | "PENDING";
  categoryId?: string | null; origin?: string; transferAccountId?: string | null; projectId?: string | null; scope?: "PERSONAL" | "BUSINESS";
  incomeKind?: string | null; notes?: string | null;
};

function Submit({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}>{pending ? "Salvando..." : editing ? "Salvar alterações" : "Adicionar lançamento"}</Button>;
}

export function TransactionForm({ options, today, defaults = {}, onSaved }: { options: Options; today: string; defaults?: TxDefaults; onSaved?: () => void }) {
  const editing = Boolean(defaults.id);
  const firstOrigin = options.accounts[0] ? `acc:${options.accounts[0].id}` : options.cards[0] ? `card:${options.cards[0].id}` : "";
  const initial = useMemo(() => ({
    type: defaults.type ?? "EXPENSE", description: defaults.description ?? "", amount: defaults.amount ?? "", date: defaults.date ?? today,
    status: defaults.status ?? "PAID", categoryId: defaults.categoryId ?? "", origin: defaults.origin ?? firstOrigin, transferAccountId: defaults.transferAccountId ?? "",
    projectId: defaults.projectId ?? "", scope: defaults.scope ?? "PERSONAL", incomeKind: defaults.incomeKind ?? "", notes: defaults.notes ?? "", installments: "1",
  }), [defaults, today, firstOrigin]);
  const [v, setV] = useState(initial);
  const [quick, setQuick] = useState("");
  const [quickInfo, setQuickInfo] = useState<string | null>(null);
  const [state, action] = useActionState(saveTransactionAction, {} as FormState);
  const lastAt = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (state.ok && state.at !== lastAt.current) {
      lastAt.current = state.at;
      if (!editing) { setV({ ...initial, origin: v.origin, date: v.date }); setQuick(""); setQuickInfo(null); }
      onSaved?.();
    }
  }, [state, editing, initial, onSaved, v.origin, v.date]);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const isCard = v.origin.startsWith("card:");
  const cats = options.categories.filter((c) => c.kind === (v.type === "INCOME" ? "INCOME" : "EXPENSE"));

  const interpret = () => {
    const q = parseQuickEntry(quick, today);
    const kind = q.type;
    const cat = q.description ? suggestCategory(q.description, kind, options.categories) : null;
    const origin = q.viaCard && options.cards[0] ? `card:${options.cards[0].id}` : !q.viaCard && v.origin.startsWith("card:") && options.accounts[0] ? `acc:${options.accounts[0].id}` : v.origin;
    setV((s) => ({
      ...s, type: kind, description: q.description || s.description, amount: q.amount ? q.amount.toFixed(2).replace(".", ",") : s.amount,
      date: q.date ?? s.date, categoryId: cat?.id ?? s.categoryId, origin: kind === "INCOME" && origin.startsWith("card:") && options.accounts[0] ? `acc:${options.accounts[0].id}` : origin,
      installments: q.installments ? String(q.installments) : s.installments, incomeKind: kind === "INCOME" && /comiss/i.test(q.description) ? "COMMISSION" : kind === "INCOME" && /sal[aá]rio/i.test(q.description) ? "SALARY" : s.incomeKind,
    }));
    const found = [q.amount ? "valor" : null, q.date ? "data" : null, q.description ? "descrição" : null, cat ? "categoria" : null, q.installments ? "parcelas" : null].filter(Boolean);
    setQuickInfo(found.length ? `Preenchi ${found.join(", ")}. Confira e salve.` : "Não reconheci valor nem descrição. Preencha abaixo.");
  };

  return (
    <div className="space-y-4">
      {!editing && (
        <div className="rounded-2xl border border-neon/20 bg-neon/[0.04] p-4">
          <label htmlFor="quick" className="mb-2 flex items-center gap-2 text-sm font-medium text-white"><Sparkles className="size-4 text-neon" />Lançamento rápido</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea id="quick" value={quick} onChange={(e) => setQuick(e.target.value)} rows={quick.includes("\n") ? 4 : 1}
              placeholder='Ex.: "gastei 150 de combustível ontem" ou cole o texto de um comprovante'
              className={`${inputCls} h-auto min-h-10 resize-y py-2.5`} />
            <Button type="button" variant="ghost" onClick={interpret} disabled={!quick.trim()}><Wand2 />Interpretar</Button>
          </div>
          {quickInfo && <p role="status" className="mt-2 text-xs text-cyan-200">{quickInfo}</p>}
          <p className="mt-2 text-[11px] text-slate-500">Só preenche o formulário: nada é salvo sem você conferir. Para lançar falando ou pela foto do comprovante, use o Cortex Assistant.</p>
        </div>
      )}

      <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {editing && <input type="hidden" name="id" value={defaults.id} />}
        <Field label="Tipo" htmlFor="type">
          <select id="type" name="type" value={v.type} onChange={set("type")} className={inputCls} disabled={editing && defaults.type === "TRANSFER"}>
            <option value="EXPENSE">Despesa</option><option value="INCOME">Receita</option><option value="TRANSFER">Transferência entre contas</option>
          </select>
          {editing && defaults.type === "TRANSFER" && <input type="hidden" name="type" value="TRANSFER" />}
        </Field>
        <Field label="Descrição" htmlFor="description" className="sm:col-span-1 lg:col-span-2">
          <input id="description" name="description" value={v.description} onChange={set("description")} required maxLength={200} placeholder="Ex.: Mercado" className={inputCls} />
        </Field>
        <Field label="Valor (R$)" htmlFor="amount">
          <input id="amount" name="amount" value={v.amount} onChange={set("amount")} required inputMode="decimal" placeholder="150,00" className={inputCls} />
        </Field>
        <Field label="Data" htmlFor="date">
          <input id="date" name="date" type="date" value={v.date} onChange={set("date")} required className={inputCls} />
        </Field>

        {v.type === "TRANSFER" ? (
          <>
            <Field label="Sai da conta" htmlFor="origin">
              <select id="origin" name="origin" value={v.origin.startsWith("acc:") ? v.origin : ""} onChange={set("origin")} required className={inputCls}>
                <option value="">Escolha</option>{options.accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Entra na conta" htmlFor="transferAccountId">
              <select id="transferAccountId" name="transferAccountId" value={v.transferAccountId} onChange={set("transferAccountId")} required className={inputCls}>
                <option value="">Escolha</option>{options.accounts.filter((a) => `acc:${a.id}` !== v.origin).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </>
        ) : (
          <>
            <Field label="Categoria" htmlFor="categoryId">
              <select id="categoryId" name="categoryId" value={v.categoryId} onChange={set("categoryId")} className={inputCls}>
                <option value="">Sem categoria</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label={v.type === "INCOME" ? "Entrou na conta" : "Conta ou cartão"} htmlFor="origin">
              <select id="origin" name="origin" value={v.origin} onChange={set("origin")} className={inputCls}>
                <option value="">Nenhuma</option>
                {options.accounts.length > 0 && <optgroup label="Contas">{options.accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>)}</optgroup>}
                {v.type === "EXPENSE" && options.cards.length > 0 && <optgroup label="Cartões de crédito">{options.cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}</option>)}</optgroup>}
              </select>
            </Field>
          </>
        )}

        {!isCard && v.type !== "TRANSFER" && (
          <Field label="Situação" htmlFor="status">
            <select id="status" name="status" value={v.status} onChange={set("status")} className={inputCls}>
              <option value="PAID">{v.type === "INCOME" ? "Recebido" : "Pago"}</option><option value="PENDING">{v.type === "INCOME" ? "A receber" : "A pagar"}</option>
            </select>
          </Field>
        )}
        {v.type === "TRANSFER" && <input type="hidden" name="status" value="PAID" />}

        {v.type === "INCOME" && (
          <Field label="Tipo de receita" htmlFor="incomeKind">
            <select id="incomeKind" name="incomeKind" value={v.incomeKind} onChange={set("incomeKind")} className={inputCls}>
              <option value="">Não informar</option><option value="SALARY">Salário</option><option value="COMMISSION">Comissão</option><option value="BONUS">Bônus</option><option value="SALE">Venda</option><option value="OTHER">Outra</option>
            </select>
          </Field>
        )}
        {v.type === "EXPENSE" && !editing && (
          <Field label="Parcelas" htmlFor="installments">
            <input id="installments" name="installments" type="number" min={1} max={72} value={v.installments} onChange={set("installments")} className={inputCls} />
          </Field>
        )}
        {v.type !== "TRANSFER" && (
          <>
            <Field label="Projeto (opcional)" htmlFor="projectId">
              <select id="projectId" name="projectId" value={v.projectId} onChange={set("projectId")} className={inputCls}>
                <option value="">Nenhum</option>{options.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Centro de custo" htmlFor="scope">
              <select id="scope" name="scope" value={v.projectId ? "BUSINESS" : v.scope} onChange={set("scope")} disabled={Boolean(v.projectId)} className={inputCls}>
                <option value="PERSONAL">Pessoal</option><option value="BUSINESS">Empresarial</option>
              </select>
              {v.projectId && <input type="hidden" name="scope" value="BUSINESS" />}
            </Field>
          </>
        )}
        <Field label="Observação" htmlFor="notes" className="sm:col-span-2">
          <input id="notes" name="notes" value={v.notes} onChange={set("notes")} maxLength={500} className={inputCls} />
        </Field>

        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <Submit editing={editing} />
          {isCard && <span className="text-xs text-slate-500">No cartão: entra na fatura do mês certo e sai do saldo quando a fatura for paga.</span>}
          {state.error && <span role="alert" className="text-sm text-rose-300">{state.error}</span>}
          {state.ok && state.message && <span role="status" className="text-sm text-emerald-300">{state.message}</span>}
        </div>
      </form>
    </div>
  );
}
