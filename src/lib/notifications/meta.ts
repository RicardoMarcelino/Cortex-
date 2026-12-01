/** Tipos de aviso do Cortex, com nome, explicação e se vai para o celular por padrão. */
export const NOTIFICATION_TYPES = [
  "BILL_DUE", "BILL_OVERDUE", "INVOICE_DUE", "EVENT_REMINDER", "TASK_OVERDUE", "PROJECT_DEADLINE", "GOAL_REACHED", "DAILY_BRIEFING", "WEEKLY_FINANCE_REVIEW", "SYSTEM",
] as const;
export type NotificationTypeName = (typeof NOTIFICATION_TYPES)[number];

export const TYPE_META: Record<NotificationTypeName, { label: string; hint: string; push: boolean; ignoresQuiet?: boolean }> = {
  BILL_DUE: { label: "Contas vencendo", hint: "Contas a pagar, com a antecedência escolhida em cada conta (padrão: 2 dias antes).", push: true },
  BILL_OVERDUE: { label: "Contas atrasadas", hint: "Contas a pagar que passaram do vencimento.", push: true },
  INVOICE_DUE: { label: "Faturas de cartão", hint: "Faturas com saldo a pagar que vencem em até 3 dias.", push: true },
  EVENT_REMINDER: { label: "Lembretes da agenda", hint: "No horário de lembrete de cada evento. Toca mesmo no silêncio noturno.", push: true, ignoresQuiet: true },
  TASK_OVERDUE: { label: "Tarefas atrasadas", hint: "Tarefas de projetos que passaram do prazo.", push: false },
  PROJECT_DEADLINE: { label: "Prazos de projeto", hint: "Projetos com prazo nos próximos 7 dias.", push: false },
  GOAL_REACHED: { label: "Metas alcançadas", hint: "Quando uma meta financeira chega ao valor-alvo.", push: true },
  DAILY_BRIEFING: { label: "Resumo do dia", hint: "Todo dia no horário escolhido: agenda, contas, tarefas e o que preparar para as reuniões.", push: true },
  WEEKLY_FINANCE_REVIEW: { label: "Revisão da semana", hint: "Toda segunda-feira: como foi a semana e o que vem.", push: true },
  SYSTEM: { label: "Relatórios e sistema", hint: "Relatório do mês pronto e avisos do próprio Cortex.", push: false },
};

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Hora local "HH:MM" de um instante num fuso. */
export function localHHMM(at: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timezone }).format(at).replace("24:", "00:");
}

/** Está no silêncio noturno? Aceita janelas que passam da meia-noite (22:00 → 07:00). */
export function isQuiet(hhmm: string, start: string | null | undefined, end: string | null | undefined) {
  if (!start || !end || start === end) return false;
  return start < end ? hhmm >= start && hhmm < end : hhmm >= start || hhmm < end;
}

/** Dia da semana de uma data "AAAA-MM-DD" (0 = domingo). */
export const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** Segunda-feira da semana de uma data. */
export function mondayOf(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** Quando um aviso de vencimento diz "hoje", "amanhã" ou "em N dias". */
export function whenText(days: number) {
  if (days < 0) return days === -1 ? "venceu ontem" : `venceu há ${-days} dias`;
  return days === 0 ? "vence hoje" : days === 1 ? "vence amanhã" : `vence em ${days} dias`;
}
