/** Converte "1.234,56", "1234.56", "R$ 150" ou "150" em número (2 casas). NaN se inválido. */
export function parseMoney(input: string | null | undefined): number {
  const s = String(input ?? "").trim().replace(/[R$\s]/g, "");
  if (!s) return NaN;
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  let normalized: string;
  if (body.includes(",")) normalized = body.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(body)) normalized = body.replace(/\./g, "");
  else normalized = body;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return NaN;
  const n = Number(normalized);
  return neg ? -n : n;
}

export const toCents = (v: number) => Math.round(v * 100);
export const fromCents = (c: number) => c / 100;
/** Valor para o banco (string com 2 casas, evita erro de ponto flutuante). */
export const dbAmount = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
