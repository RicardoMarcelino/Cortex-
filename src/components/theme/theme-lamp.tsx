"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Lightbulb, LightbulbOff, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { syncTheme, useTheme } from "@/lib/theme";
import { THEME_LABEL, type ThemeMode } from "@/lib/theme-shared";
import { cn } from "@/lib/utils";

const noop = () => () => {};
const OPTIONS: { mode: ThemeMode; icon: LucideIcon; hint: string }[] = [
  { mode: "light", icon: Sun, hint: "Fundo claro" },
  { mode: "dark", icon: Moon, hint: "Fundo escuro" },
  { mode: "system", icon: Monitor, hint: "Segue o aparelho" },
];

/**
 * Lâmpada de tema: aba colada na lateral direita da tela.
 * Acesa = modo claro; apagada = modo escuro; o selinho de monitor aparece no automático.
 * O mesmo pedido pode ser feito falando: "Cortex, por favor, modo claro".
 */
export function ThemeLamp() {
  const { mode, effective, setMode } = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // o React pode refazer o <html> na hidratação (ex.: página 404): reaplica o tema salvo
  useEffect(() => { syncTheme(); }, []);

  // liga as transições de cor só depois do primeiro desenho (a página nunca "pisca" ao abrir)
  useEffect(() => { const id = requestAnimationFrame(() => document.documentElement.setAttribute("data-theme-ready", "")); return () => cancelAnimationFrame(id); }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  // a lâmpada depende do aparelho (tema salvo, claro/escuro do sistema): só existe depois de montar no navegador,
  // assim o HTML do servidor e o da hidratação nunca divergem.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return null;

  const lit = effective === "light";
  const Bulb = lit ? Lightbulb : LightbulbOff;
  const label = `Tema: ${THEME_LABEL[mode]}`;

  return (
    <div ref={box} data-theme-lamp data-theme-mode={mode} data-theme-effective={effective} className="theme-lamp fixed top-[34%] z-40 print:hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={`${label}. Abrir opções de tema`} title={label}
        className={cn("relative grid h-11 w-10 place-items-center rounded-l-2xl border border-r-0 border-line bg-abyss shadow-panel transition hover:w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon/60 sm:w-11 sm:hover:w-12",
          lit ? "text-amber-400" : "text-slate-400 hover:text-neon")}>
        <Bulb className={cn("size-[22px] transition", lit && "fill-amber-300/60")} />
        {mode === "system" && <Monitor className="absolute bottom-1 left-1.5 size-3 text-slate-500" aria-hidden="true" />}
      </button>

      {open && (
        <div role="menu" aria-label="Escolher o tema" className="absolute right-full top-0 mr-2 w-56 animate-fade-up rounded-2xl border border-line bg-abyss/95 p-1.5 shadow-neon backdrop-blur-2xl">
          {OPTIONS.map(({ mode: m, icon: Icon, hint }) => (
            <button key={m} type="button" role="menuitemradio" aria-checked={mode === m} data-theme-option={m}
              onClick={() => { setMode(m); setOpen(false); }}
              className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition", mode === m ? "bg-neon/10 text-ink" : "text-slate-300 hover:bg-wash/[0.05] hover:text-ink")}>
              <Icon className="size-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1"><span className="block">{THEME_LABEL[m]}</span><span className="block text-[11px] text-slate-500">{hint}</span></span>
              {mode === m && <Check className="size-4 shrink-0 text-neon" />}
            </button>
          ))}
          <p className="px-3 pb-1.5 pt-2 text-[11px] leading-snug text-slate-500">Ou fale: “Cortex, por favor, modo claro”.</p>
        </div>
      )}
    </div>
  );
}
