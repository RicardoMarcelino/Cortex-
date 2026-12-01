import { normalize } from "@/lib/finance/text";

/**
 * Acha o item cujo nome bate com o que a IA (ou você) escreveu: "nubank" → "Nubank Roxinho".
 * Só devolve quando a escolha é clara; na dúvida devolve null e o cartão pede para você escolher.
 */
export function bestMatch<T extends { id: string; name: string }>(wanted: string | null | undefined, items: T[]): T | null {
  const w = normalize(wanted ?? "").trim();
  if (!w) return null;
  const scored = items.map((it) => {
    const n = normalize(it.name);
    let s = 0;
    if (n === w) s = 100;
    else if (n.startsWith(w) || w.startsWith(n)) s = 80;
    else if (n.includes(w) || w.includes(n)) s = 60;
    else {
      const ws = w.split(/\s+/).filter((x) => x.length > 2);
      const hit = ws.filter((x) => n.includes(x)).length;
      s = ws.length ? Math.round((hit / ws.length) * 50) : 0;
    }
    return { it, s };
  }).filter((x) => x.s >= 40).sort((a, b) => b.s - a.s);
  if (!scored.length) return null;
  if (scored.length > 1 && scored[0].s === scored[1].s) return null; // empate: não chuta
  return scored[0].it;
}

/** "2026-12-02T10:30" → partes; aceita também só a data. */
export function splitLocal(v: string): { date: string; time: string | null } | null {
  const m = v.trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  return { date: m[1], time: m[2] ? `${m[2]}:${m[3]}` : null };
}

/** Texto curto e limpo para mostrar e gravar (sem quebras e com limite). */
export const clean = (s: unknown, max = 200) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
