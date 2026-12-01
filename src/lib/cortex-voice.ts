"use client";

import { useSyncExternalStore } from "react";

/**
 * A voz do Cortex e a boca do rosto.
 * - Com a voz do servidor (OpenAI): toca o áudio e mede o volume real (Web Audio) a cada quadro.
 * - Sem ela: a voz do próprio navegador (pt-BR); a boca pulsa a cada palavra falada.
 * Quem pede "reduzir movimento" ouve a voz, mas a boca fica parada.
 */
type State = { speaking: boolean; level: number };
let state: State = { speaking: false, level: 0 };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach((l) => l()); };
const SERVER: State = { speaking: false, level: 0 };

export function useCortexVoice(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => SERVER);
}

let audio: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let raf = 0;
let serverVoice: boolean | null = null; // descoberto na primeira fala
let token = 0;

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Texto bom para falar: sem marcas de fonte [1], links e símbolos. */
export function speakable(text: string) {
  return text.replace(/\[\d+\]/g, "").replace(/https?:\/\/\S+/g, "").replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim().slice(0, 1200);
}

export function stopSpeaking() {
  token++;
  cancelAnimationFrame(raf);
  if (audio) { audio.pause(); audio.src = ""; audio = null; }
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  set({ speaking: false, level: 0 });
}

export async function speak(raw: string, opts: { onEnd?: () => void } = {}) {
  const text = speakable(raw);
  stopSpeaking();
  if (!text) { opts.onEnd?.(); return; }
  const my = ++token;
  const done = () => { if (my !== token) return; cancelAnimationFrame(raf); set({ speaking: false, level: 0 }); opts.onEnd?.(); };

  if (serverVoice !== false) {
    try {
      const r = await fetch("/api/assistente/voz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      if (my !== token) return;
      if (r.ok) {
        serverVoice = true;
        const url = URL.createObjectURL(await r.blob());
        if (my !== token) return;
        audio = new Audio(url);
        audio.onended = () => { URL.revokeObjectURL(url); done(); };
        audio.onerror = () => { URL.revokeObjectURL(url); done(); };
        try {
          ctx = ctx ?? new AudioContext();
          const src = ctx.createMediaElementSource(audio);
          const an = ctx.createAnalyser(); an.fftSize = 512;
          src.connect(an); an.connect(ctx.destination);
          const buf = new Uint8Array(an.fftSize);
          const tick = () => {
            an.getByteTimeDomainData(buf);
            let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2;
            set({ level: reduced() ? 0 : Math.min(1, Math.sqrt(sum / buf.length) * 4) });
            raf = requestAnimationFrame(tick);
          };
          tick();
        } catch { /* sem Web Audio: toca sem medir */ }
        set({ speaking: true });
        await audio.play();
        return;
      }
      if (r.status === 404) serverVoice = false;
    } catch { /* cai para a voz do navegador */ }
  }

  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) { done(); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "pt-BR"; u.rate = 1.03;
  const voice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith("pt-br")) ?? synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith("pt"));
  if (voice) u.voice = voice;
  let decay = 0;
  const pulse = () => { decay = Math.max(0, decay - 0.06); set({ level: reduced() ? 0 : decay }); raf = requestAnimationFrame(pulse); };
  u.onstart = () => { set({ speaking: true }); pulse(); };
  u.onboundary = () => { decay = 0.55 + Math.random() * 0.4; };
  u.onend = done; u.onerror = done;
  synth.speak(u);
}

/** Para testes e demonstração: window.__cxSpeak("texto") */
if (typeof window !== "undefined") (window as unknown as { __cxSpeak?: (t: string) => void }).__cxSpeak = (t: string) => { void speak(t); };
