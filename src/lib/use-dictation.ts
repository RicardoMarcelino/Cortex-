"use client";

import { useEffect, useRef, useState } from "react";

type Rec = {
  start: () => void; stop: () => void; abort: () => void; lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
type W = { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };

/**
 * Ditado em português pelo reconhecimento de voz do navegador (Chrome, Edge, Safari).
 * `onFinal` recebe cada frase concluída; `interim` mostra o que ainda está sendo falado.
 * `once`: para sozinho depois da primeira frase (modo conversa).
 */
export function useDictation({ onFinal, once = false }: { onFinal: (text: string) => void; once?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Rec | null>(null);
  const cb = useRef(onFinal);
  cb.current = onFinal;

  useEffect(() => {
    const w = window as unknown as W;
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    return () => rec.current?.abort();
  }, []);

  const start = () => {
    const w = window as unknown as W;
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C || listening) return;
    const r = new C(); r.lang = "pt-BR"; r.continuous = !once; r.interimResults = true;
    r.onresult = (e) => {
      let fin = "", mid = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else mid += t; }
      if (fin.trim()) cb.current(fin.trim());
      setInterim(mid);
    };
    r.onend = () => { setListening(false); setInterim(""); };
    r.onerror = (e) => { setListening(false); setInterim(""); if (e.error === "not-allowed") setError("Permita o microfone no navegador para falar com o Cortex."); };
    rec.current = r; setError(null);
    try { r.start(); setListening(true); } catch { setListening(false); }
  };
  const stop = () => rec.current?.stop();

  return { supported, listening, interim, error, start, stop, toggle: () => (listening ? stop() : start()) };
}
