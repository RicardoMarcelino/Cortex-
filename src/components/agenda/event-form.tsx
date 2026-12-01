"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { saveEventAction } from "@/app/(app)/agenda/actions";
import type { FormState } from "@/app/(app)/actions";
import { Field, inputCls } from "@/components/finance/ui";
import { cn } from "@/lib/utils";

export type EventDefaults = {
  id?: string; title: string; date: string; endDate: string; startTime: string; endTime: string; allDay: boolean;
  location: string; description: string; priority: string; context: string; important: boolean; projectId: string;
  freq: string; interval: number; byDay: number[]; ends: string; until: string; count: number; reminders: number[];
};

const REMINDERS = [[0, "Na hora"], [10, "10 min antes"], [30, "30 min antes"], [60, "1 hora antes"], [1440, "1 dia antes"], [10080, "1 semana antes"]] as const;
const WEEK = [[1, "S"], [2, "T"], [3, "Q"], [4, "Q"], [5, "S"], [6, "S"], [0, "D"]] as const;
const WEEK_FULL = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function Submit({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending}>{pending ? "Salvando..." : editing ? "Salvar alterações" : "Criar evento"}</Button>;
}

export function EventForm({ defaults, projects, recurring, occurrence, connected }: { defaults: EventDefaults; projects: { id: string; name: string }[]; recurring: boolean; occurrence: number | null; connected: boolean }) {
  const [v, setV] = useState(defaults);
  const [state, action] = useActionState(saveEventAction, {} as FormState);
  const set = <K extends keyof EventDefaults>(k: K, val: EventDefaults[K]) => setV((s) => ({ ...s, [k]: val }));
  const on = (k: keyof EventDefaults) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(k, e.target.value as never);
  const dow = new Date(`${v.date}T12:00:00Z`).getUTCDay();

  return (
    <form action={action} className="space-y-5">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {occurrence && <input type="hidden" name="occurrence" value={occurrence} />}
      {recurring && (
        <fieldset className="rounded-xl border border-neon/25 bg-neon/[0.04] p-3">
          <legend className="px-1 text-xs text-cyan-200">Este evento se repete</legend>
          <label className="mr-5 inline-flex items-center gap-2 text-sm text-slate-200"><input type="radio" name="scope" value="this" defaultChecked={Boolean(occurrence)} disabled={!occurrence} className="accent-cyan-400" />Só esta ocorrência</label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-200"><input type="radio" name="scope" value="series" defaultChecked={!occurrence} className="accent-cyan-400" />Toda a série</label>
        </fieldset>
      )}

      <Field label="Título" htmlFor="title"><input id="title" name="title" value={v.title} onChange={on("title")} required maxLength={200} placeholder="Ex.: Reunião com fornecedor" className={cn(inputCls, "h-11 text-base")} autoFocus={!v.id} /></Field>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" value={v.date} onChange={(e) => setV((s) => ({ ...s, date: e.target.value, endDate: s.endDate < e.target.value ? e.target.value : s.endDate }))} required className={inputCls} /></Field>
        {!v.allDay && <Field label="Início" htmlFor="startTime"><input id="startTime" name="startTime" type="time" value={v.startTime} onChange={on("startTime")} required className={inputCls} /></Field>}
        <Field label="Termina em" htmlFor="endDate"><input id="endDate" name="endDate" type="date" value={v.endDate} min={v.date} onChange={on("endDate")} className={inputCls} /></Field>
        {!v.allDay && <Field label="Fim" htmlFor="endTime"><input id="endTime" name="endTime" type="time" value={v.endTime} onChange={on("endTime")} className={inputCls} /></Field>}
      </div>
      <label className="inline-flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="allDay" checked={v.allDay} onChange={(e) => set("allDay", e.target.checked)} className="size-4 accent-cyan-400" />Dia inteiro</label>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Repetir" htmlFor="freq">
          <select id="freq" name="freq" value={v.freq} onChange={on("freq")} className={inputCls}>
            <option value="NONE">Não repete</option><option value="DAILY">Todo dia</option><option value="WEEKDAYS">Dias úteis (seg a sex)</option>
            <option value="WEEKLY">Toda semana (toda {WEEK_FULL[dow]} ou dias escolhidos)</option><option value="MONTHLY">Todo mês no dia {Number(v.date.slice(8))}</option><option value="YEARLY">Todo ano</option>
          </select>
        </Field>
        {["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(v.freq) && <Field label="A cada" htmlFor="interval"><input id="interval" name="interval" type="number" min={1} max={99} value={v.interval} onChange={(e) => set("interval", Number(e.target.value))} className={cn(inputCls, "w-24")} /></Field>}
      </div>
      {v.freq === "WEEKLY" && (
        <div role="group" aria-label="Dias da semana" className="flex gap-1.5">
          {WEEK.map(([d, l]) => {
            const checked = v.byDay.length ? v.byDay.includes(d) : d === dow;
            return (
              <label key={d} title={WEEK_FULL[d]} className={cn("grid size-9 cursor-pointer place-items-center rounded-full border text-xs", checked ? "border-neon bg-neon/20 text-white" : "border-line text-slate-400")}>
                <input type="checkbox" name="byDay" value={d} checked={checked} onChange={(e) => set("byDay", e.target.checked ? [...new Set([...(v.byDay.length ? v.byDay : [dow]), d])] : (v.byDay.length ? v.byDay : [dow]).filter((x) => x !== d))} className="sr-only" aria-label={WEEK_FULL[d]} />{l}
              </label>
            );
          })}
        </div>
      )}
      {v.freq !== "NONE" && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
          <span className="text-slate-500">Termina:</span>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="ends" value="NEVER" checked={v.ends === "NEVER"} onChange={() => set("ends", "NEVER")} className="accent-cyan-400" />nunca</label>
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="ends" value="UNTIL" checked={v.ends === "UNTIL"} onChange={() => set("ends", "UNTIL")} className="accent-cyan-400" />em</label>
          <input type="date" name="until" value={v.until} min={v.date} onChange={on("until")} disabled={v.ends !== "UNTIL"} aria-label="Data final da repetição" className={cn(inputCls, "w-auto")} />
          <label className="inline-flex items-center gap-1.5"><input type="radio" name="ends" value="COUNT" checked={v.ends === "COUNT"} onChange={() => set("ends", "COUNT")} className="accent-cyan-400" />após</label>
          <input type="number" name="count" min={1} max={999} value={v.count} onChange={(e) => set("count", Number(e.target.value))} disabled={v.ends !== "COUNT"} aria-label="Número de vezes" className={cn(inputCls, "w-20")} /><span>vezes</span>
        </div>
      )}

      <fieldset>
        <legend className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">Lembretes</legend>
        <div className="flex flex-wrap gap-1.5">
          {REMINDERS.map(([m, l]) => {
            const checked = v.reminders.includes(m);
            return <label key={m} className={cn("cursor-pointer rounded-full border px-3 py-1 text-xs", checked ? "border-neon bg-neon/15 text-white" : "border-line text-slate-400")}><input type="checkbox" name="reminder" value={m} checked={checked} onChange={(e) => set("reminders", e.target.checked ? [...v.reminders, m].slice(0, 5) : v.reminders.filter((x) => x !== m))} className="sr-only" />{l}</label>;
          })}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">{connected ? "Os lembretes vão junto para o Google Agenda e tocam no seu celular." : "Conecte o Google Agenda para os lembretes tocarem no celular. Os avisos do próprio Cortex chegam na Etapa 9."}</p>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Local" htmlFor="location"><input id="location" name="location" value={v.location} onChange={on("location")} maxLength={200} placeholder="Endereço, loja ou link da reunião" className={inputCls} /></Field>
        <Field label="Projeto (opcional)" htmlFor="projectId"><select id="projectId" name="projectId" value={v.projectId} onChange={on("projectId")} className={inputCls}><option value="">Nenhum</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Contexto" htmlFor="context"><select id="context" name="context" value={v.context} onChange={on("context")} className={inputCls}><option value="PERSONAL">Pessoal</option><option value="PROFESSIONAL">Profissional</option></select></Field>
        <Field label="Prioridade" htmlFor="priority"><select id="priority" name="priority" value={v.priority} onChange={on("priority")} className={inputCls}><option value="LOW">Baixa</option><option value="MEDIUM">Média</option><option value="HIGH">Alta</option><option value="URGENT">Urgente</option></select></Field>
      </div>
      <label className="inline-flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" name="important" checked={v.important} onChange={(e) => set("important", e.target.checked)} className="size-4 accent-amber-400" />Data importante (aniversário, renovação, prazo pessoal)</label>
      <Field label="Descrição" htmlFor="description"><textarea id="description" name="description" value={v.description} onChange={on("description")} rows={3} maxLength={5000} className={cn(inputCls, "h-auto py-2")} /></Field>

      <div className="flex flex-wrap items-center gap-3">
        <Submit editing={Boolean(v.id)} />
        {state.error && <span role="alert" className="text-sm text-rose-300">{state.error}</span>}
      </div>
    </form>
  );
}
