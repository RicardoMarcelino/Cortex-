import { parseMoney } from "./money";
import { parseDate } from "./statement";
import { normalize } from "./text";

export type QuickEntry = { type: "INCOME" | "EXPENSE"; amount: number | null; description: string; date: string | null; installments: number | null; viaCard: boolean };

const MONEY_RE = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*(?:reais|real|conto|contos))?/gi;

/**
 * Interpreta uma frase ("gastei 150 de combustível ontem", "recebi 2.300 de comissão")
 * ou o texto de um comprovante colado (valor total, data, estabelecimento).
 * Só PREENCHE o formulário: nada é gravado sem você conferir e salvar.
 */
export function parseQuickEntry(input: string, today: string): QuickEntry {
  const text = input.trim();
  const n = normalize(text);
  const type: "INCOME" | "EXPENSE" = /\b(recebi|receita|entrada|ganhei|salario|comissao|pix recebido|credito em conta)\b/.test(n) ? "INCOME" : "EXPENSE";

  // valor: prioriza "total", "valor pago", "valor", "R$"
  let amount: number | null = null;
  const labeled = n.match(/(?:valor total|total pago|valor pago|total|valor)\s*[:\-]?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)/);
  if (labeled) amount = parseMoney(labeled[1]);
  if (amount === null || Number.isNaN(amount)) {
    amount = null;
    for (const m of text.matchAll(MONEY_RE)) {
      const after = normalize(text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 8));
      const before = normalize(text.slice(Math.max(0, (m.index ?? 0) - 1), m.index ?? 0));
      if (/^\s*(x|vezes|parcela|dias?|mes|meses|\/)/.test(after) || before === "/") continue;
      if (/^\d{1,2}\/\d{1,2}/.test(text.slice(m.index ?? 0))) continue; // é data (dd/mm)
      const v = parseMoney(m[1]);
      if (!Number.isNaN(v) && v > 0) { amount = v; break; }
    }
  }

  // data: dd/mm/aaaa, "hoje", "ontem", "anteontem"
  let date: string | null = null;
  const dm = text.match(/\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\b/);
  if (dm) date = parseDate(dm[1]);
  else if (/\banteontem\b/.test(n)) date = shift(today, -2);
  else if (/\bontem\b/.test(n)) date = shift(today, -1);
  else if (/\bhoje\b/.test(n)) date = today;

  const inst = n.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas)\b/);
  const installments = inst ? Number(inst[1]) : null;
  const viaCard = /\b(cartao|credito|no credito|parcelado)\b/.test(n) || (installments ?? 0) > 1;

  // descrição: em frase, o que vem depois de "com/de/no/na/em"; em comprovante, a 1ª linha com letras
  let description = "";
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 2) {
    description = lines.find((l) => /[a-zA-ZÀ-ú]{3,}/.test(l) && !/^(cnpj|cpf|data|hora|valor|total|forma|cartao|autoriza|nsu|via)/i.test(normalize(l))) ?? "";
  } else {
    const mm = n.match(/\b(?:com|de|no|na|em|do|da|pelo|pela|para|pra)\s+([a-z0-9][^,.;]*)$/);
    if (mm) {
      const start = n.lastIndexOf(mm[1]);
      description = text.slice(start, start + mm[1].length);
    }
    description = description
      .replace(/\b(hoje|ontem|anteontem|no cartao|no credito|parcelado|em \d+\s*x|\d+\s*x|\d+\s*vezes)\b/gi, "")
      .replace(/\s+/g, " ").trim();
  }
  description = description.replace(/^(r\$\s*)?[\d.,]+\s*(reais)?\s*/i, "").slice(0, 120);
  return { type, amount, description: description ? description.charAt(0).toUpperCase() + description.slice(1) : "", date, installments, viaCard };
}

function shift(iso: string, days: number) {
  const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}
