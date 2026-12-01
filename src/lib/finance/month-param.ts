/** Lê "YYYY-MM" da URL; se inválido, usa o mês de hoje. */
export function monthParam(v: string | undefined, today: string) {
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : today.slice(0, 7);
}
export function monthLabel(ym: string) {
  const s = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
