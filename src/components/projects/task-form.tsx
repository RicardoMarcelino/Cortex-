import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { Field, inputCls } from "@/components/finance/ui";
import { TASK_LABEL } from "@/lib/projects/health";
import type { FormState } from "@/app/(app)/actions";

type T = { id?: string; title?: string; description?: string | null; priority?: string; status?: string; dueDate?: string | null; milestoneId?: string | null; assigneeId?: string | null; estimateMinutes?: number | null };

export function TaskForm({ action, projectId, slug, t = {}, milestones, members, submit }: { action: (s: FormState, f: FormData) => Promise<FormState>; projectId: string; slug: string; t?: T; milestones: { id: string; name: string }[]; members: { id: string; name: string }[]; submit: string }) {
  return (
    <ActionForm action={action} resetOnSuccess={!t.id} className="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <input type="hidden" name="projectId" value={projectId} /><input type="hidden" name="slug" value={slug} />
      {t.id && <input type="hidden" name="id" value={t.id} />}
      <Field label="Tarefa" htmlFor="t-title" className="col-span-2 lg:col-span-3"><input id="t-title" name="title" required maxLength={200} defaultValue={t.title} placeholder="Ex.: Tela de cadastro" className={inputCls} /></Field>
      <Field label="Prioridade" htmlFor="t-prio"><select id="t-prio" name="priority" defaultValue={t.priority ?? "MEDIUM"} className={inputCls}><option value="LOW">Baixa</option><option value="MEDIUM">Média</option><option value="HIGH">Alta</option><option value="URGENT">Urgente</option></select></Field>
      <Field label="Prazo" htmlFor="t-due"><input id="t-due" name="dueDate" type="date" defaultValue={t.dueDate ?? ""} className={inputCls} /></Field>
      <Field label="Situação" htmlFor="t-status"><select id="t-status" name="status" defaultValue={t.status ?? "TODO"} className={inputCls}>{Object.entries(TASK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Fase (roadmap)" htmlFor="t-ms" className="col-span-1 lg:col-span-2"><select id="t-ms" name="milestoneId" defaultValue={t.milestoneId ?? ""} className={inputCls}><option value="">Sem fase</option>{milestones.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
      <Field label="Responsável" htmlFor="t-who" className="col-span-1 lg:col-span-2"><select id="t-who" name="assigneeId" defaultValue={t.assigneeId ?? ""} className={inputCls}><option value="">Eu</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
      <Field label="Estimativa (horas)" htmlFor="t-est" className="col-span-2 lg:col-span-2"><input id="t-est" name="estimateHours" inputMode="decimal" defaultValue={t.estimateMinutes ? String(t.estimateMinutes / 60).replace(".", ",") : ""} placeholder="Ex.: 2,5" className={inputCls} /></Field>
      <Field label="Detalhes" htmlFor="t-desc" className="col-span-2 lg:col-span-6"><textarea id="t-desc" name="description" rows={t.id ? 4 : 1} maxLength={5000} defaultValue={t.description ?? ""} className={`${inputCls} h-auto py-2`} /></Field>
      <div className="col-span-2 lg:col-span-6"><SubmitButton>{submit}</SubmitButton></div>
    </ActionForm>
  );
}
