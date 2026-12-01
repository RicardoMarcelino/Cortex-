"use client";

import { useSyncExternalStore } from "react";

/**
 * "O Cortex está pensando": verdadeiro enquanto há uma ação do servidor ou uma troca de tela em andamento.
 * Conta as requisições do próprio Next (Server Actions e navegação) e mostra pelo menos 900 ms,
 * para o movimento não piscar.
 */
let pending = 0; let thinking = false; let offTimer: ReturnType<typeof setTimeout> | null = null; let since = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(on: boolean) {
  if (on) { if (offTimer) { clearTimeout(offTimer); offTimer = null; } if (!thinking) { thinking = true; since = Date.now(); emit(); } return; }
  const wait = Math.max(0, 900 - (Date.now() - since));
  if (offTimer) clearTimeout(offTimer);
  offTimer = setTimeout(() => { thinking = false; offTimer = null; emit(); }, wait);
}

let installed = false;
export function installActivityTracker() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    // ações do servidor e trocas de tela contam; pré-carregamento de links em segundo plano não
    const mine = !h.has("next-router-prefetch") && (h.has("next-action") || h.has("rsc"));
    if (mine) { pending++; set(true); }
    try { return await orig(input, init); }
    finally { if (mine) { pending = Math.max(0, pending - 1); if (pending === 0) set(false); } }
  };
  // para demonstração e testes: window.__cxThink(true|false)
  (window as unknown as { __cxThink: (on: boolean) => void }).__cxThink = (on: boolean) => (on ? cortexThinking.start() : cortexThinking.stop());
  // envio de formulário sem JavaScript do Next (raro) também conta
  document.addEventListener("submit", () => { set(true); set(false); }, true);
}

/** Liga ou desliga manualmente (ex.: enquanto a IA responde no chat). */
export const cortexThinking = { start: () => { pending++; set(true); }, stop: () => { pending = Math.max(0, pending - 1); if (!pending) set(false); } };

export function useCortexThinking() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => thinking, () => false);
}
