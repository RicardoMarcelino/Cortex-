import { parseMoney } from "./money";
import { normalize } from "./text";

/** Linha de extrato já normalizada. amount > 0 entrada, < 0 saída. */
export type StatementRow = { date: string; description: string; amount: number; externalId: string | null; line: number };
export type ParseResult = { rows: StatementRow[]; errors: { line: number; message: string }[]; format: "CSV" | "OFX"; mapping?: CsvMapping };
export type CsvMapping = { date: number; description: number; amount?: number; debit?: number; credit?: number; invertSign?: boolean };

// ---------------------------------------------------------------- datas
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return valid(y, +m[2], +m[1]); }
  m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX: 20261130120000[-3:BRT]
  if (m) return valid(+m[1], +m[2], +m[3]);
  return null;
}
function valid(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- CSV
/** Divide uma linha CSV respeitando aspas. */
export function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function detectSeparator(header: string): string {
  const counts = [";", ",", "\t"].map((s) => [s, splitCsvLine(header, s).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

const H = {
  date: ["data", "date", "dt", "data lancamento", "data do lancamento", "data movimento"],
  description: ["descricao", "description", "historico", "lancamento", "title", "titulo", "estabelecimento", "detalhes", "memo"],
  amount: ["valor", "amount", "valor (r$)", "valor r$", "quantia"],
  debit: ["debito", "saida", "saidas", "debit"],
  credit: ["credito", "entrada", "entradas", "credit"],
};

/** Descobre as colunas pelo cabeçalho (Nubank, Inter, Itaú, C6, Santander e afins). */
export function detectMapping(headers: string[]): CsvMapping | null {
  const n = headers.map((h) => normalize(h).replace(/\s+/g, " ").trim());
  const find = (keys: string[]) => n.findIndex((h) => keys.includes(h) || keys.some((k) => h.startsWith(k)));
  const date = find(H.date);
  const description = find(H.description);
  const amount = find(H.amount);
  const debit = find(H.debit);
  const credit = find(H.credit);
  if (date < 0 || description < 0) return null;
  if (amount >= 0) return { date, description, amount };
  if (debit >= 0 || credit >= 0) return { date, description, debit: debit >= 0 ? debit : undefined, credit: credit >= 0 ? credit : undefined };
  return null;
}

export function parseCsv(text: string, mapping?: CsvMapping): ParseResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], errors: [{ line: 1, message: "Arquivo sem linhas de dados." }], format: "CSV" };
  const sep = detectSeparator(lines[0]);
  const headers = splitCsvLine(lines[0], sep);
  const map = mapping ?? detectMapping(headers);
  if (!map) return { rows: [], errors: [{ line: 1, message: `Não reconheci as colunas (${headers.join(", ")}). Preciso de data, descrição e valor (ou débito/crédito).` }], format: "CSV" };
  const rows: StatementRow[] = []; const errors: ParseResult["errors"] = [];
  lines.slice(1).forEach((line, i) => {
    const cols = splitCsvLine(line, sep);
    const lineNo = i + 2;
    const date = parseDate(cols[map.date] ?? "");
    const description = (cols[map.description] ?? "").replace(/\s+/g, " ").trim();
    let amount: number;
    if (map.amount !== undefined) amount = parseMoney(cols[map.amount]);
    else {
      const d = map.debit !== undefined ? parseMoney(cols[map.debit] || "0") : 0;
      const c = map.credit !== undefined ? parseMoney(cols[map.credit] || "0") : 0;
      amount = (Number.isNaN(c) ? 0 : Math.abs(c)) - (Number.isNaN(d) ? 0 : Math.abs(d));
    }
    if (map.invertSign) amount = -amount;
    if (!date) return errors.push({ line: lineNo, message: `Data inválida: "${cols[map.date] ?? ""}"` });
    if (!description) return errors.push({ line: lineNo, message: "Descrição vazia" });
    if (Number.isNaN(amount) || amount === 0) return errors.push({ line: lineNo, message: `Valor inválido: "${map.amount !== undefined ? cols[map.amount] : ""}"` });
    rows.push({ date, description, amount: Math.round(amount * 100) / 100, externalId: null, line: lineNo });
  });
  return { rows, errors, format: "CSV", mapping: map };
}

// ---------------------------------------------------------------- OFX
export function parseOfx(text: string): ParseResult {
  const rows: StatementRow[] = []; const errors: ParseResult["errors"] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  if (!blocks.length) return { rows, errors: [{ line: 0, message: "Nenhum lançamento (<STMTTRN>) encontrado no OFX." }], format: "OFX" };
  const tag = (b: string, t: string) => b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";
  blocks.forEach((raw, i) => {
    const b = raw.split(/<\/STMTTRN>/i)[0];
    const date = parseDate(tag(b, "DTPOSTED"));
    const amount = Number(tag(b, "TRNAMT").replace(",", "."));
    const description = (tag(b, "MEMO") || tag(b, "NAME")).replace(/\s+/g, " ");
    const fitid = tag(b, "FITID") || null;
    if (!date || !Number.isFinite(amount) || amount === 0 || !description) return errors.push({ line: i + 1, message: "Lançamento incompleto no OFX" });
    rows.push({ date, description, amount: Math.round(amount * 100) / 100, externalId: fitid, line: i + 1 });
  });
  return { rows, errors, format: "OFX" };
}

/** Lê bytes de um extrato: tenta UTF-8 e cai para Latin-1 (comum em bancos brasileiros). */
export function decodeStatement(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (!utf8.includes("�")) return utf8;
  return new TextDecoder("latin1").decode(bytes);
}

export function parseStatement(fileName: string, text: string, mapping?: CsvMapping): ParseResult {
  const isOfx = /\.ofx$/i.test(fileName) || /<OFX>/i.test(text);
  return isOfx ? parseOfx(text) : parseCsv(text, mapping);
}

/** Id estável para deduplicar linhas sem FITID: data|valor|descrição|ocorrência. */
export function rowFingerprint(r: StatementRow, occurrence: number): string {
  return `h:${r.date}|${r.amount.toFixed(2)}|${normalize(r.description).replace(/\s+/g, " ").slice(0, 60)}|${occurrence}`;
}
