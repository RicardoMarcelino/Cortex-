"use client";

import { useEffect, useRef, useState } from "react";

const fmtMoney = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Número que sobe até o valor ao aparecer na tela (e ao mudar). Sem animação para quem pede menos movimento. */
export function CountUp({ value, format = "money", duration = 900, className }: { value: number; format?: "money" | "int"; duration?: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(value); return; }
    const start = performance.now(); const a = from.current; let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / duration); const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  const text = format === "money" ? fmtMoney(shown) : Math.round(shown).toLocaleString("pt-BR");
  return <span className={className} aria-label={format === "money" ? fmtMoney(value) : String(value)}>{text}</span>;
}
