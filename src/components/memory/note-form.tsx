import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { Field, inputCls } from "@/components/finance/ui";
import { TYPE_LABEL } from "@/lib/memory/detect";
import type { FormState } from "@/app/(app)/actions";

type N = { id?: string; type?: string; title?: string; content?: string; url?: string | null; language?: string | null; sourceRef?: string | null; projectId?: string | null; tags?: string[]; isPinned?: boolean; inInbox?: boolean };
const ORDER = ["NOTE", "IDEA", "LINK", "SNIPPET", "PROMPT", "SUMMARY", "GLOSSARY", "VOICE", "DECISION", "RESEARCH", "LEARNING", "PLANNING", "BUSINESS", "PROFESSIONAL", "DOCUMENT"] as const;

export function NoteForm({ action, n = {}, projects, submit }: { action: (s: FormState, f: FormData) => Promise<FormState>; n?: N; projects: { id: string; name: string }[]; submit: string }) {
  return (
    <ActionForm action={action} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {n.id && <input type="hidden" name="id" value={n.id} />}
      <Field label="Título" htmlFor="n-title" className="col-span-2 lg:col-span-3"><input id="n-title" name="title" required maxLength={200} defaultValue={n.title} className={inputCls} /></Field>
      <Field label="Tipo" htmlFor="n-type"><select id="n-type" name="type" defaultValue={n.type ?? "NOTE"} className={inputCls}>{ORDER.map((k) => <option key={k} value={k}>{TYPE_LABEL[k]}</option>)}</select></Field>
      <Field label={n.type === "GLOSSARY" ? "Definição" : n.type === "SUMMARY" ? "Resumo com suas palavras (como se explicasse para alguém)" : "Conteúdo"} htmlFor="n-content" className="col-span-2 lg:col-span-4">
        <textarea id="n-content" name="content" rows={n.type === "SNIPPET" || n.type === "PROMPT" ? 12 : 9} maxLength={400000} defaultValue={n.content} spellCheck={n.type !== "SNIPPET"}
          className={`${inputCls} h-auto py-2.5 ${n.type === "SNIPPET" || n.type === "PROMPT" ? "font-mono text-[13px]" : ""}`} />
        <span className="mt-1 block text-[11px] text-slate-500">Ligue notas escrevendo <code>[[Título de outra nota]]</code>. Etiquetas também podem ir no texto com <code>#etiqueta</code>.</span>
      </Field>
      <Field label="Etiquetas (separadas por vírgula)" htmlFor="n-tags" className="col-span-2"><input id="n-tags" name="tags" defaultValue={(n.tags ?? []).join(", ")} placeholder="vendas, follow-up" className={inputCls} /></Field>
      <Field label="Link (opcional)" htmlFor="n-url" className="col-span-2"><input id="n-url" name="url" type="url" defaultValue={n.url ?? ""} placeholder="https://" className={inputCls} /></Field>
      <Field label="Fonte (livro, curso, autor)" htmlFor="n-src" className="col-span-2"><input id="n-src" name="sourceRef" maxLength={500} defaultValue={n.sourceRef ?? ""} className={inputCls} /></Field>
      <Field label="Linguagem (código)" htmlFor="n-lang"><input id="n-lang" name="language" maxLength={30} defaultValue={n.language ?? ""} placeholder="python, sql..." className={inputCls} /></Field>
      <Field label="Projeto" htmlFor="n-proj"><select id="n-proj" name="projectId" defaultValue={n.projectId ?? ""} className={inputCls}><option value="">Nenhum</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="pinned" defaultChecked={n.isPinned} className="size-4 accent-cyan-400" />Fixar no topo</label>
      <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="inbox" defaultChecked={n.inInbox} className="size-4 accent-cyan-400" />Deixar na caixa de entrada</label>
      <div className="col-span-2"><SubmitButton>{submit}</SubmitButton></div>
    </ActionForm>
  );
}
