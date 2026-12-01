/** Hora (0–23) no fuso do usuário: o servidor roda em UTC. */
export function hourIn(timezone: string, now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", hourCycle: "h23" }).format(now));
}

export function greeting(hour: number) {
  if (hour < 5) return "Boa madrugada";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function greetingFor(timezone: string, now = new Date()) {
  return greeting(hourIn(timezone, now));
}
