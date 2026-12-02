/**
 * Tema do Cortex: claro, escuro ou o do sistema.
 * A escolha fica neste aparelho (localStorage + cookie) e vale já no primeiro desenho da página:
 * o script de THEME_INIT_SCRIPT roda antes do React e põe a classe certa no <html>, sem piscar.
 */
export type ThemeMode = "light" | "dark" | "system";
export const THEME_KEY = "cortex-theme";
export const THEME_MODES: readonly ThemeMode[] = ["light", "dark", "system"];
export const THEME_LABEL: Record<ThemeMode, string> = { light: "Claro", dark: "Escuro", system: "Automático (sistema)" };
export const COLOR = { dark: "#050811", light: "#f3f6fb" } as const;

export const isThemeMode = (v: unknown): v is ThemeMode => v === "light" || v === "dark" || v === "system";

/** Mesmo código, em texto, para rodar no <head> antes do React. Mantenha as duas versões iguais. */
export const THEME_INIT_SCRIPT = `(function(){try{var m=null;try{m=localStorage.getItem("${THEME_KEY}")}catch(e){}if(m!=="light"&&m!=="dark"&&m!=="system"){var c=document.cookie.match(/(?:^|; )${THEME_KEY}=([a-z]+)/);m=c&&(c[1]==="light"||c[1]==="dark"||c[1]==="system")?c[1]:"system"}var d=m==="dark"||(m==="system"&&!(window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches));var h=document.documentElement;h.classList.toggle("dark",d);h.classList.toggle("light",!d);h.style.colorScheme=d?"dark":"light";h.dataset.themeMode=m;var t=document.querySelector('meta[name="theme-color"]');if(t)t.setAttribute("content",d?"${COLOR.dark}":"${COLOR.light}")}catch(e){}})();`;

