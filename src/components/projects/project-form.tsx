import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { Field, inputCls } from "@/components/finance/ui";
import { STATUS_LABEL } from "@/lib/projects/health";
import type { FormState } from "@/app/(app)/actions";

type P = { id?: string; name?: string; description?: string | null; objective?: string | null; category?: string; status?: string; scope?: string; startDate?: string | null; dueDate?: string | null; color?: string; approvedBudget?: number; initialInvestment?: number; monthlyCost?: number; expectedMonthlyRevenue?: number };
const brl = (n?: number) => (n ? n.toFixed(2).replace(".", ",") : "");

export function ProjectForm({ action, p = {}, submit }: { action: (s: FormState, f: FormData) => Promise<FormState>; p?: P; submit: string }) {
  return (
    <ActionForm action={action} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {p.id && <input type="hidden" name="id" value={p.id} />}
      <Field label="Nome" htmlFor="p-name" className="col-span-2"><input id="p-name" name="name" required maxLength={120} defaultValue={p.name} placeholder="Ex.: App de agendamento" className={inputCls} /></Field>
      <Field label="Categoria" htmlFor="p-cat"><input id="p-cat" name="category" maxLength={60} defaultValue={p.category ?? "Geral"} className={inputCls} /></Field>
      <Field label="Status" htmlFor="p-status"><select id="p-status" name="status" defaultValue={p.status ?? "PLANNING"} className={inputCls}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Objetivo (o que é sucesso)" htmlFor="p-obj" className="col-span-2 lg:col-span-4"><input id="p-obj" name="objective" maxLength={2000} defaultValue={p.objective ?? ""} placeholder="Ex.: 100 nutricionistas pagando até junho" className={inputCls} /></Field>
      <Field label="Descrição" htmlFor="p-desc" className="col-span-2 lg:col-span-4"><textarea id="p-desc" name="description" rows={2} maxLength={4000} defaultValue={p.description ?? ""} className={`${inputCls} h-auto py-2`} /></Field>
      <Field label="Início" htmlFor="p-start"><input id="p-start" name="startDate" type="date" defaultValue={p.startDate ?? ""} className={inputCls} /></Field>
      <Field label="Prazo" htmlFor="p-due"><input id="p-due" name="dueDate" type="date" defaultValue={p.dueDate ?? ""} className={inputCls} /></Field>
      <Field label="Centro de custo" htmlFor="p-scope"><select id="p-scope" name="scope" defaultValue={p.scope ?? "BUSINESS"} className={inputCls}><option value="BUSINESS">Empresarial</option><option value="PERSONAL">Pessoal</option></select></Field>
      <Field label="Cor" htmlFor="p-color"><input id="p-color" name="color" type="color" defaultValue={p.color ?? "#3b82f6"} className="h-10 w-full cursor-pointer rounded-xl border border-line bg-transparent" /></Field>
      <Field label="Orçamento aprovado (R$)" htmlFor="p-budget"><input id="p-budget" name="approvedBudget" inputMode="decimal" defaultValue={brl(p.approvedBudget)} placeholder="0,00" className={inputCls} /></Field>
      <Field label="Investimento inicial (R$)" htmlFor="p-inv"><input id="p-inv" name="initialInvestment" inputMode="decimal" defaultValue={brl(p.initialInvestment)} placeholder="0,00" className={inputCls} /></Field>
      <Field label="Custo mensal previsto (R$)" htmlFor="p-mc"><input id="p-mc" name="monthlyCost" inputMode="decimal" defaultValue={brl(p.monthlyCost)} placeholder="0,00" className={inputCls} /></Field>
      <Field label="Receita mensal esperada (R$)" htmlFor="p-mr"><input id="p-mr" name="expectedMonthlyRevenue" inputMode="decimal" defaultValue={brl(p.expectedMonthlyRevenue)} placeholder="0,00" className={inputCls} /></Field>
      {!p.id && <label className="col-span-2 flex items-center gap-2 text-sm text-slate-300 lg:col-span-4"><input type="checkbox" name="phases" defaultChecked className="size-4 accent-cyan-400" />Criar as fases <b className="text-white">MVP</b> e <b className="text-white">Melhorias futuras</b> no roadmap</label>}
      <div className="col-span-2 lg:col-span-4"><SubmitButton>{submit}</SubmitButton></div>
    </ActionForm>
  );
}
