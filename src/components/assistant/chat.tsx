"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type FileUIPart, type UIMessage } from "ai";
import { BookOpen, Camera, Loader2, Mic, MicOff, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { ActionCard } from "./action-card";
import { Button } from "@/components/ui/button";
import type { ActionCard as Card } from "@/server/domain/assistant/actions";
import { cortexThinking } from "@/lib/cortex-activity";
import { speak, stopSpeaking } from "@/lib/cortex-voice";
import { useDictation } from "@/lib/use-dictation";
import { setThemeMode, useTheme } from "@/lib/theme";
import { parseThemeCommand, themeReply } from "@/lib/theme-command";
import { cn } from "@/lib/utils";

type Source = { n: number; id: string; titulo: string; link: string };
type ToolPart = { type: string; state: string; output?: unknown; errorText?: string; toolCallId: string };

const READING = { buscar_memoria: "Consultando a memória", resumo_financeiro: "Conferindo as finanças", agenda: "Olhando a agenda", caixa_de_entrada: "Lendo a caixa de entrada" } as Record<string, string>;
const SUGGESTIONS = ["Quanto tenho de saldo?", "O que tenho na agenda esta semana?", "Gastei 45 de almoço hoje", "O que eu anotei sobre preço?"];

function textOf(m: UIMessage) {
  return m.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("\n");
}
function sourcesOf(m: UIMessage): Source[] {
  const out: Source[] = [];
  for (const p of m.parts) {
    if (p.type !== "tool-buscar_memoria") continue;
    const r = (p as ToolPart).output as { resultados?: Source[] } | undefined;
    for (const s of r?.resultados ?? []) if (!out.some((o) => o.n === s.n)) out.push(s);
  }
  return out;
}

/** Texto da resposta com as fontes [1], [2] viradas em links para a nota. */
function RichText({ text, sources }: { text: string; sources: Source[] }) {
  const parts = text.split(/(\[\d+\])/g);
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((t, i) => {
        const m = t.match(/^\[(\d+)\]$/);
        const s = m ? sources.find((x) => x.n === Number(m[1])) : null;
        return s ? <Link key={i} href={s.link} title={s.titulo} className="mx-0.5 rounded bg-neon/15 px-1 font-mono text-[11px] text-neon hover:bg-neon/25">[{s.n}]</Link> : <span key={i}>{t}</span>;
      })}
    </p>
  );
}

/** Foto do comprovante: reduz no próprio aparelho (até 1600 px, JPEG) antes de enviar. */
async function shrink(file: File): Promise<FileUIPart> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return { type: "file", mediaType: "image/jpeg", url: c.toDataURL("image/jpeg", 0.85), filename: file.name.slice(0, 100) };
}

function errorText(e: Error | undefined) {
  if (!e) return null;
  try { const j = JSON.parse(e.message) as { error?: string }; if (j.error) return j.error; } catch { /* texto simples */ }
  return e.message || "Algo deu errado. Tente de novo.";
}

export function AssistantChat({ conversationId, initialMessages, enabled, compact = false, voiceMode = false, initialInput = "", onCount }: {
  conversationId: string; initialMessages: UIMessage[]; enabled: boolean; compact?: boolean; voiceMode?: boolean; initialInput?: string; onCount?: (n: number) => void;
}) {
  const [input, setInput] = useState(initialInput);
  const [files, setFiles] = useState<FileUIPart[]>([]);
  const [readAloud, setReadAloud] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const handsFreeRef = useRef(false);
  handsFreeRef.current = handsFree;
  const readRef = useRef(false);
  readRef.current = readAloud;

  useEffect(() => { try { setReadAloud(localStorage.getItem("cortex-read-aloud") === "1" || voiceMode); } catch { setReadAloud(voiceMode); } }, [voiceMode]);
  const toggleRead = () => setReadAloud((v) => { try { localStorage.setItem("cortex-read-aloud", v ? "0" : "1"); } catch { /* sem armazenamento */ } if (v) stopSpeaking(); return !v; });

  const transport = useMemo(() => new DefaultChatTransport({
    api: "/api/assistente/chat",
    prepareSendMessagesRequest: ({ id, messages }) => ({ body: { id, message: messages.at(-1) } }),
  }), []);

  const { messages, sendMessage, setMessages, status, error, stop, clearError } = useChat({
    id: conversationId, messages: initialMessages, transport,
    onFinish: ({ message, isError, isAbort }) => {
      if (isError || isAbort || message.role !== "assistant") return;
      const t = textOf(message);
      if ((readRef.current || handsFreeRef.current) && t) void speak(t, { onEnd: () => { if (handsFreeRef.current) dictation.start(); } });
      else if (handsFreeRef.current) dictation.start();
    },
  });
  const busy = status === "submitted" || status === "streaming";

  // o rosto "pensa" enquanto a IA responde
  useEffect(() => { if (!busy) return; cortexThinking.start(); return () => cortexThinking.stop(); }, [busy]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [messages, status]);
  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => { onCount?.(messages.length); }, [messages.length, onCount]);

  const { effective } = useTheme();

  /** Pedido de tema ("Cortex, modo claro"): troca na hora, neste aparelho, e só confirma depois de ver o tema aplicado. */
  const runThemeCommand = (mode: "light" | "dark" | "system", said: string) => {
    stopSpeaking(); clearError();
    const applied = setThemeMode(mode);
    const worked = mode === "system" || applied === mode;
    const reply = worked ? themeReply(mode, applied) : "Não consegui trocar o tema agora. Use a lâmpada na lateral da tela.";
    const id = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
    setMessages((prev) => [...prev, { id: id(), role: "user", parts: [{ type: "text", text: said }] }, { id: id(), role: "assistant", parts: [{ type: "text", text: reply }] }]);
    setInput("");
    if (readRef.current || handsFreeRef.current) void speak(reply, { onEnd: () => { if (handsFreeRef.current) dictation.start(); } });
    else if (handsFreeRef.current) dictation.start();
  };

  const send = (text: string) => {
    const t = text.trim();
    if (!files.length && !busy) { const mode = parseThemeCommand(t); if (mode) { runThemeCommand(mode, t); return; } }
    if ((!t && !files.length) || busy || !enabled) return;
    stopSpeaking(); clearError();
    void sendMessage(files.length ? { text: t || "Lance este comprovante.", files } : { text: t });
    setInput(""); setFiles([]);
  };

  // ditado comum: pedido de tema falado vale na hora (sem apertar enviar); o resto vira texto no campo
  const dictation = useDictation({ once: handsFree, onFinal: (t) => {
    if (handsFreeRef.current) { send(t); return; }
    const mode = parseThemeCommand(t);
    if (mode) runThemeCommand(mode, t); else setInput((s) => (s ? `${s.trimEnd()} ` : "") + t);
  } });
  const startHandsFree = () => { setHandsFree(true); handsFreeRef.current = true; stopSpeaking(); dictation.start(); };
  const stopHandsFree = () => { setHandsFree(false); handsFreeRef.current = false; dictation.stop(); stopSpeaking(); };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", compact ? "text-sm" : "text-[15px]")}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-2 pt-2">
            <p className="text-center text-xs text-slate-500">Experimente:</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {SUGGESTIONS.map((s) => <button key={s} type="button" disabled={!enabled} onClick={() => send(s)} className="rounded-full border border-line px-3 py-1 text-xs text-slate-300 hover:border-neon/40 hover:text-ink disabled:opacity-50">{s}</button>)}
              <button type="button" data-suggest-theme onClick={() => send(effective === "light" ? "Cortex, modo escuro" : "Cortex, modo claro")} className="rounded-full border border-line px-3 py-1 text-xs text-slate-300 hover:border-neon/40 hover:text-ink">{effective === "light" ? "Cortex, modo escuro" : "Cortex, modo claro"}</button>
            </div>
          </div>
        )}
        {messages.map((m) => {
          const sources = m.role === "assistant" ? sourcesOf(m) : [];
          return (
            <div key={m.id} data-role={m.role} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div className={cn("min-w-0 max-w-[92%] rounded-2xl px-3.5 py-2.5", m.role === "user" ? "bg-tech/25 text-ink" : "border border-line bg-wash/[0.03] text-slate-200")}>
                {m.parts.map((p, i) => {
                  if (p.type === "text") return m.role === "assistant" ? <RichText key={i} text={(p as { text: string }).text} sources={sources} /> : <p key={i} className="whitespace-pre-wrap break-words">{(p as { text: string }).text}</p>;
                  if (p.type === "file") {
                    const f = p as FileUIPart;
                    // eslint-disable-next-line @next/next/no-img-element
                    return f.mediaType?.startsWith("image/") ? <img key={i} src={f.url} alt="Foto enviada" className="mt-1 max-h-40 rounded-lg" /> : null;
                  }
                  if (!p.type.startsWith("tool-")) return null;
                  const tp = p as unknown as ToolPart;
                  const name = tp.type.slice(5);
                  if (name.startsWith("propor_")) {
                    if (tp.state === "output-available") {
                      const out = tp.output as Partial<Card> & { erro?: string | null };
                      if (out?.actionId) return <ActionCard key={out.actionId} card={out as Card} />;
                      return <p key={i} className="mt-1 text-xs text-amber-200">{out?.erro || "Não consegui preparar o cartão."}</p>;
                    }
                    if (tp.state === "output-error") return <p key={i} className="mt-1 text-xs text-rose-200">Não consegui preparar o cartão.</p>;
                    return <p key={i} className="mt-1 flex items-center gap-2 text-xs text-slate-400"><Loader2 className="size-3.5 animate-spin" />Preparando o cartão...</p>;
                  }
                  return <p key={i} className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-500"><BookOpen className="size-3" />{READING[name] ?? "Consultando"}{tp.state !== "output-available" && "..."}</p>;
                })}
                {sources.length > 0 && (
                  <ol className="mt-2 space-y-0.5 border-t border-line pt-2 text-xs text-slate-400">
                    {sources.map((s) => <li key={s.n}><Link href={s.link} className="hover:text-neon">[{s.n}] {s.titulo}</Link></li>)}
                  </ol>
                )}
              </div>
            </div>
          );
        })}
        {status === "submitted" && <p className="flex items-center gap-2 text-xs text-slate-400"><Loader2 className="size-3.5 animate-spin" />Pensando...</p>}
        {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200" role="alert">{errorText(error)}</p>}
        <div ref={bottom} />
      </div>

      {!enabled && (
        <p className="mt-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
          A IA ainda não está ligada. Coloque <code className="font-mono">ANTHROPIC_API_KEY</code> ou <code className="font-mono">OPENAI_API_KEY</code> no servidor (arquivo .env ou Vercel → Settings → Environment Variables). Enquanto isso, o Cortex já obedece pedidos de tema: “modo claro”, “modo escuro”.
        </p>
      )}
      {(
        <form className="mt-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          {files.length > 0 && (
            <div className="mb-2 flex gap-2">
              {files.map((f, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt="Comprovante" className="size-14 rounded-lg object-cover" />
                  <button type="button" aria-label="Tirar a foto" onClick={() => setFiles((x) => x.filter((_, k) => k !== i))} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-abyss text-slate-300 ring-1 ring-line"><X className="size-3" /></button>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-end gap-1.5 rounded-2xl border border-line bg-wash/[0.03] p-1.5 focus-within:border-neon/40">
            <textarea id="cortex-input" value={input + (dictation.interim && !handsFree ? ` ${dictation.interim}` : "")} onChange={(e) => setInput(e.target.value)} rows={compact ? 1 : 2} maxLength={4000}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
              placeholder={handsFree ? "Pode falar..." : enabled ? "Pergunte ou peça algo ao Cortex" : "Diga ou escreva: modo claro"} aria-label="Mensagem para o Cortex"
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-ink placeholder:text-slate-500 focus:outline-none" />
            <input ref={photo} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden
              onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const part = await shrink(f).catch(() => null); if (part) setFiles((x) => [...x, part].slice(0, 2)); } }} />
            {enabled && <Button type="button" size="icon" variant="subtle" title="Foto de comprovante" aria-label="Foto de comprovante" onClick={() => photo.current?.click()}><Camera /></Button>}
            {dictation.supported && !handsFree && (
              <Button type="button" size="icon" variant="subtle" title={dictation.listening ? "Parar ditado" : "Ditar mensagem"} aria-label={dictation.listening ? "Parar ditado" : "Ditar mensagem"} onClick={dictation.toggle}
                className={cn(dictation.listening && "text-rose-300")}>{dictation.listening ? <MicOff /> : <Mic />}</Button>
            )}
            {busy
              ? <Button type="button" size="icon" variant="ghost" title="Parar" aria-label="Parar resposta" onClick={() => stop()}><Square /></Button>
              : <Button type="submit" size="icon" title="Enviar" aria-label="Enviar" disabled={!input.trim() && !files.length}><Send /></Button>}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <button type="button" onClick={toggleRead} className="inline-flex items-center gap-1.5 hover:text-ink" aria-pressed={readAloud}>
              {readAloud ? <Volume2 className="size-3.5 text-neon" /> : <VolumeX className="size-3.5" />}{readAloud ? "Lendo respostas em voz alta" : "Ler respostas em voz alta"}
            </button>
            {voiceMode && dictation.supported && (
              handsFree
                ? <Button type="button" size="sm" variant="danger" onClick={stopHandsFree}><MicOff />Encerrar conversa por voz</Button>
                : <Button type="button" size="sm" variant="ghost" onClick={startHandsFree}><Mic />Conversar por voz</Button>
            )}
          </div>
          {dictation.error && <p className="mt-1 text-xs text-amber-200">{dictation.error}</p>}
          {handsFree && dictation.listening && <p className="mt-1 text-xs text-neon">Ouvindo... {dictation.interim}</p>}
        </form>
      )}
    </div>
  );
}
