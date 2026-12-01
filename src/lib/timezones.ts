export const TIMEZONES = [
  { id: "America/Sao_Paulo", label: "Brasília (São Paulo, Rio, Sul, Nordeste)" },
  { id: "America/Manaus", label: "Amazonas (Manaus)" },
  { id: "America/Cuiaba", label: "Mato Grosso (Cuiabá)" },
  { id: "America/Belem", label: "Pará (Belém)" },
  { id: "America/Fortaleza", label: "Ceará (Fortaleza)" },
  { id: "America/Recife", label: "Pernambuco (Recife)" },
  { id: "America/Rio_Branco", label: "Acre (Rio Branco)" },
  { id: "America/Noronha", label: "Fernando de Noronha" },
] as const;

export const TIMEZONE_IDS = TIMEZONES.map((t) => t.id) as [string, ...string[]];
