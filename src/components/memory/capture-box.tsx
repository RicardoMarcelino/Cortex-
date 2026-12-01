"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Inbox, Mic, MicOff } from "lucide-react";
import { captureAction } from "@/app/(app)/memoria/actions";
import type { FormState } from "@/app/(app)/actions";
import { detectCapture, TYPE_LABEL } from "@/lib/memory/detect";
import { suggestTags } from "@/lib/memory/tags";
import { cortexThinking } from "@/lib/cortex-activity";
import { cn } from "@/lib/utils";

type Rec = { start: () => void; stop: () => void; abort: () => void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

function Save() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-neon px-4 text-sm font-medium text-abyss shadow-neon hover:brightness-110 disabled:opacity-60"><Inbox className="size-4" />{pending ? "Guardando..." : "Guardar"}</button>;
}

/**
 * Despejo de ideias: escreva, cole um link ou um código, ou dite por voz.
 * O tipo e as etiquetas aparecem na hora; nada é organizado sem você ver.
 * O ditado usa o reconhecimento de voz do próprio navegador (pt-BR).
 */
export function CaptureBox({ projectId, compact = false }: { projectId?: string; compact?: boolean }) {
  const [text, setText] = useState("");
  const [voice, setVoice] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [supported, setSupported] = useState(true);
  const [state, action] = useActionState(captureAction, {} as FormState);
  const rec = useRef<Rec | null>(null);
  const last = useRef<number | undefined>(undefined);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setSupported(Boolean(W.SpeechRecognition || W.webkitSpeechRecognition));
  }, []);
  useEffect(() => { if (state.ok && state.at !== last.current) { last.current = state.at; setText(""); setVoice(false); setInterim(""); } }, [state]);
  useEffect(() => () => rec.current?.abort(), []);

  const toggle = () => {
    if (listening) { rec.current?.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const C = W.SpeechRecognition ?? W.webkitSpeechRecognition; if (!C) return;
    const r = new C(); r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let fin = "", mid = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else mid += t; }
      if (fin) setText((s) => (s ? `${s.trimEnd()} ` : "") + fin.trim());
      setInterim(mid);
    };
    r.onend = () => { setListening(false); setInterim(""); cortexThinking.stop(); };
    r.onerror = () => { setListening(false); setInterim(""); };
    rec.current = r; r.start(); setListening(true); setVoice(true); cortexThinking.start();
  };

  const d = text.trim() ? detectCapture(text) : null;
  const tags = d ? suggestTags(text, d.url, d.language) : [];

  return (
    <form action={action} className={cn("rounded-2xl border border-neon/20 bg-neon/[0.04]", compact ? "p-3" : "p-4")}>
      <input type="hidden" name="voice" value={voice ? "1" : "0"} />
      {projectId && <input type="hidden" name="projectId" value={projectId} />}
      <label htmlFor="capture" className="mb-2 flex items-center gap-2 text-sm font-medium text-white"><Inbox className="size-4 text-neon" />Captura rápida</label>
      <textarea ref={area} id="capture" name="text" value={text + (interim ? ` ${interim}` : "")} onChange={(e) => setText(e.target.value)} rows={compact ? 2 : 3} maxLength={50000}
        placeholder="Despeje aqui: uma ideia, um link, um código, um prompt, um termo: definição... ou toque no microfone e fale."
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") e.currentTarget.form?.requestSubmit(); }}
        className="w-full resize-y rounded-xl border border-line bg-white/[0.03] px-3 py-2.5 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-neon/50 focus:ring-2 focus:ring-neon/15" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={toggle} disabled={!supported} aria-pressed={listening} title={supported ? (listening ? "Parar de ouvir" : "Ditar por voz") : "Este navegador não tem ditado. Use o microfone do teclado do celular."}
          className={cn("inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-sm disabled:opacity-50", listening ? "border-rose-400/50 bg-rose-500/15 text-rose-100" : "border-line text-slate-200 hover:border-neon/40")}>
          {listening ? <><MicOff className="size-4" /><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-rose-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-rose-400" /></span>Ouvindo... toque para parar</> : <><Mic className="size-4" />Ditar</>}
        </button>
        <Save />
        {d && <span className="text-xs text-slate-400">Vai como <b className="text-cyan-100">{voice && d.type !== "LINK" && d.type !== "SNIPPET" ? "Nota de voz" : TYPE_LABEL[d.type]}</b>{d.language ? ` (${d.language})` : ""}{tags.length ? ` · ${tags.map((t) => "#" + t).join(" ")}` : ""}</span>}
        {state.error && <span role="alert" className="text-sm text-rose-300">{state.error}</span>}
        {state.ok && state.message && !text && <span role="status" className="text-sm text-emerald-300">{state.message}</span>}
      </div>
      {!compact && <p className="mt-2 text-[11px] text-slate-500">Dica: comece com <code>ideia:</code>, <code>prompt:</code>, <code>resumo:</code>, <code>termo:</code> ou <code>código:</code> para escolher o tipo. <kbd className="rounded border border-line px-1">Ctrl</kbd>+<kbd className="rounded border border-line px-1">Enter</kbd> guarda.</p>}
    </form>
  );
}
