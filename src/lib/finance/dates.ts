/** Último dia do mês (1–12). */
export function lastDayOfMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Mesmo dia N meses depois, ajustando para o último dia quando o mês é mais curto (31/01 → 28/02). */
export function addMonthsKeepDay(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const ny = t.getUTCFullYear(), nm = t.getUTCMonth() + 1;
  const day = Math.min(d, lastDayOfMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Data com dia fixo dentro de um mês ("YYYY-MM"), ajustada ao tamanho do mês. */
export function dayInMonth(ym: string, day: number): string {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(Math.min(day, lastDayOfMonth(y, m))).padStart(2, "0")}`;
}

export function ymAdd(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}
