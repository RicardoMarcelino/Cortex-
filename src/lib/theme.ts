"use client";

import { useSyncExternalStore } from "react";

import { COLOR, THEME_KEY, isThemeMode, type ThemeMode } from "./theme-shared";
export { THEME_KEY, THEME_LABEL, THEME_MODES, THEME_INIT_SCRIPT, isThemeMode, type ThemeMode } from "./theme-shared";

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function readMode(): ThemeMode {
  try { const v = localStorage.getItem(THEME_KEY); if (isThemeMode(v)) return v; } catch { /* sem armazenamento */ }
  const c = typeof document !== "undefined" ? document.cookie.match(new RegExp(`(?:^|; )${THEME_KEY}=([a-z]+)`)) : null;
  return c && isThemeMode(c[1]) ? c[1] : "system";
}

export const systemPrefersDark = () => !(typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches);
export const resolveTheme = (mode: ThemeMode): "light" | "dark" => (mode === "dark" || (mode === "system" && systemPrefersDark()) ? "dark" : "light");

/** Põe o tema na página. Devolve o tema que ficou de fato aplicado (lido de volta do <html>). */
export function applyTheme(mode: ThemeMode): "light" | "dark" {
  const eff = resolveTheme(mode);
  const h = document.documentElement;
  h.classList.toggle("dark", eff === "dark");
  h.classList.toggle("light", eff === "light");
  h.style.colorScheme = eff;
  h.dataset.themeMode = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLOR[eff]);
  return h.classList.contains("light") ? "light" : "dark";
}

/** Troca o tema, guarda a escolha e avisa quem estiver olhando. Devolve o tema aplicado. */
export function setThemeMode(mode: ThemeMode): "light" | "dark" {
  try { localStorage.setItem(THEME_KEY, mode); } catch { /* sem armazenamento: vale só nesta visita */ }
  document.cookie = `${THEME_KEY}=${mode}; path=/; max-age=31536000; samesite=lax`;
  const applied = applyTheme(mode);
  emit();
  return applied;
}

/** Reaplica o tema salvo. Serve depois da hidratação: se o React refizer o <html> (ex.: página 404), o tema volta. */
export function syncTheme(): "light" | "dark" {
  const applied = applyTheme(readMode());
  emit();
  return applied;
}

type Snap = { mode: ThemeMode; effective: "light" | "dark" };
let snap: Snap = { mode: "system", effective: "dark" };
function read(): Snap {
  const mode = readMode();
  const effective = document.documentElement.classList.contains("light") ? "light" : "dark";
  if (snap.mode !== mode || snap.effective !== effective) snap = { mode, effective };
  return snap;
}
const SERVER: Snap = { mode: "system", effective: "dark" };

function subscribe(l: () => void) {
  listeners.add(l);
  const mq = window.matchMedia?.("(prefers-color-scheme: light)");
  const onSystem = () => { if (readMode() === "system") { applyTheme("system"); emit(); } };
  const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY) { applyTheme(readMode()); emit(); } };
  mq?.addEventListener?.("change", onSystem);
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(l); mq?.removeEventListener?.("change", onSystem); window.removeEventListener("storage", onStorage); };
}

export function useTheme() {
  const s = useSyncExternalStore(subscribe, read, () => SERVER);
  return { mode: s.mode, effective: s.effective, setMode: setThemeMode };
}
