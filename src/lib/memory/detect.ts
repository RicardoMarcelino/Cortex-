import { fold } from "./text";

export type MemType = "IDEA" | "NOTE" | "LINK" | "SNIPPET" | "PROMPT" | "SUMMARY" | "GLOSSARY" | "VOICE" | "DOCUMENT" | "RESEARCH" | "DECISION" | "PROFESSIONAL" | "BUSINESS" | "PLANNING" | "LEARNING";

export const TYPE_LABEL: Record<MemType, string> = {
  IDEA: "Ideia", NOTE: "Nota", LINK: "Link", SNIPPET: "Código", PROMPT: "Prompt de IA", SUMMARY: "Resumo", GLOSSARY: "Glossário", VOICE: "Nota de voz",
  DOCUMENT: "Arquivo", RESEARCH: "Pesquisa", DECISION: "Decisão", PROFESSIONAL: "Profissional", BUSINESS: "Negócio", PLANNING: "Planejamento", LEARNING: "Estudo",
};

const URL_RE = /https?:\/\/[^\s<>"']+/i;
const PREFIX: [RegExp, MemType][] = [
  [/^(ideia|insight|ideia de app|ideia de negocio)\s*[:\-–]\s*/i, "IDEA"],
  [/^(prompt)\s*[:\-–]\s*/i, "PROMPT"],
  [/^(resumo|aprendi|licao|lição)\s*[:\-–]\s*/i, "SUMMARY"],
  [/^(glossario|glossário|termo|o que e|o que é)\s*[:\-–]\s*/i, "GLOSSARY"],
  [/^(codigo|código|snippet|comando)\s*[:\-–]\s*/i, "SNIPPET"],
  [/^(nota|anotacao|anotação)\s*[:\-–]\s*/i, "NOTE"],
];

/** Linguagem provável de um trecho de código. */
export function detectLanguage(code: string): string | null {
  const c = code.trim();
  const fence = c.match(/^```([a-z0-9+#-]+)/i);
  if (fence) return fence[1].toLowerCase();
  if (/^\s*(def |import \w+|from \w+ import|print\(|elif |self\.)/m.test(c)) return "python";
  if (/^\s*(SELECT|INSERT INTO|UPDATE \w+ SET|CREATE TABLE|ALTER TABLE|WITH \w+ AS)\b/im.test(c)) return "sql";
  if (/^\s*(\$ |sudo |npm |npx |git |cd |ls |docker |curl |pip |brew )/m.test(c)) return "bash";
  if (/^\s*<(!doctype|html|div|span|section|head|body|a |p>|button)/im.test(c)) return "html";
  if (/^\s*[.#]?[a-z-]+\s*\{[^}]*:[^}]*;/im.test(c)) return "css";
  if (/\b(interface|type)\s+\w+\s*[={<]|:\s*(string|number|boolean)\b/.test(c)) return "typescript";
  if (/\b(const|let|function|=>|console\.log|export default|require\()\b/.test(c)) return "javascript";
  if (/^\s*[{[]\s*"/.test(c)) return "json";
  return null;
}

function looksLikeCode(t: string) {
  if (/^```/.test(t.trim())) return true;
  const lines = t.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return /^\s*(\$ |sudo |npm |npx |git )/.test(t);
  const codey = lines.filter((l) => /[;{}()=<>]|^\s{2,}\S|^\s*(def|import|const|let|function|SELECT|class|return|if|for)\b/.test(l)).length;
  return codey / lines.length >= 0.6 && detectLanguage(t) !== null;
}

export type Detected = { type: MemType; title: string; content: string; url: string | null; language: string | null };

/**
 * Entende o que foi capturado: link, código, prompt, glossário, resumo, ideia ou nota.
 * Prefixos ("ideia:", "prompt:", "resumo:", "termo:", "código:") decidem quando existem.
 */
export function detectCapture(raw: string): Detected {
  let text = raw.replace(/\r/g, "").trim();
  let type: MemType | null = null;
  for (const [re, t] of PREFIX) if (re.test(text)) { type = t; text = text.replace(re, ""); break; }
  const url = text.match(URL_RE)?.[0]?.replace(/[).,;]+$/, "") ?? null;
  const firstLine = text.split("\n")[0].trim();
  if (!type) {
    if (url && text.replace(url, "").trim().length < 160) type = "LINK";
    else if (looksLikeCode(text)) type = "SNIPPET";
    else if (/\{\{\s*\w+\s*\}\}/.test(text) || /^(voc[eê] [eé]|aja como|atue como|act as|you are)\b/i.test(fold(text))) type = "PROMPT";
    else if (/^[^\n:=]{2,60}\s*(:|=|—|–)\s+\S/.test(firstLine) && text.split("\n").length <= 3 && firstLine.length < 240) type = "GLOSSARY";
    else type = text.length <= 280 && !text.includes("\n") ? "IDEA" : "NOTE";
  }
  const language = type === "SNIPPET" ? detectLanguage(text) : null;
  let title = firstLine;
  if (type === "LINK" && url) title = text.replace(url, "").trim().split("\n")[0] || "";
  if (type === "GLOSSARY") title = firstLine.split(/\s*(?::|=|—|–)\s+/)[0];
  if (type === "SNIPPET") { title = text.split("\n").find((l) => /^\s*(#|\/\/|--)\s*\S/.test(l))?.replace(/^\s*(#|\/\/|--)\s*/, "") ?? `Código ${language ?? ""}`.trim(); text = text.replace(/^```[a-z0-9+#-]*\n?/i, "").replace(/\n?```\s*$/, ""); }
  title = title.replace(/^#+\s*/, "").slice(0, 120).trim() || (type === "LINK" && url ? new URL(url).hostname.replace(/^www\./, "") : "Sem título");
  return { type, title, content: text, url: type === "LINK" ? url : url, language };
}
