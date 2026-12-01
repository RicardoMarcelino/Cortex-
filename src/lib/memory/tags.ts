import { fold } from "./text";

const DOMAINS: [RegExp, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)vimeo\.com$/, "vídeo"], [/(^|\.)github\.com$|(^|\.)gitlab\.com$/, "repositório"],
  [/(^|\.)medium\.com$|substack\.com$|(^|\.)dev\.to$/, "artigo"], [/^docs\.|developer\.|(^|\.)readthedocs\.io$/, "documentação"],
  [/(^|\.)figma\.com$/, "design"], [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)linkedin\.com$/, "linkedin"], [/(^|\.)(x|twitter)\.com$/, "post"],
  [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)notion\.(so|site)$/, "notion"], [/(^|\.)npmjs\.com$|(^|\.)pypi\.org$/, "pacote"],
];
const TOPICS: [string, string[]][] = [
  ["vendas", ["venda", "vender", "cliente", "lead", "follow", "objecao", "proposta", "negociacao", "prospeccao", "fechamento", "test drive", "script"]],
  ["marketing", ["marketing", "instagram", "campanha", "anuncio", "trafego", "conteudo", "post", "reels", "copy", "funil"]],
  ["ia", [" ia ", "inteligencia artificial", "gpt", "claude", "llm", "prompt", "agente", "embedding"]],
  ["programação", ["codigo", "api", "deploy", "bug", "react", "next", "python", "javascript", "typescript", "sql", "banco de dados", "frontend", "backend"]],
  ["finanças", ["dinheiro", "investimento", "orcamento", "juros", "financeiro", "renda", "lucro", "custo"]],
  ["saúde", ["treino", "academia", "dieta", "proteina", "sono", "suplement", "calorias", "carga"]],
  ["estudos", ["curso", "livro", "aula", "resumo", "estudar", "aprendi", "feynman"]],
  ["negócios", ["empresa", "negocio", "startup", "mvp", "saas", "socio", "cnpj", "faturamento"]],
  ["carros", ["carro", "byd", "veiculo", "concessionaria", "revisao", "seguro auto"]],
];

/** Etiquetas sugeridas: #hashtags do texto, tipo de site do link, linguagem do código e assuntos. */
export function suggestTags(text: string, url: string | null, language: string | null): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_-]{2,30})/gu)) out.add(m[2].toLowerCase());
  if (url) { try { const host = new URL(url).hostname.replace(/^www\./, ""); for (const [re, t] of DOMAINS) if (re.test(host)) out.add(t); } catch { /* link inválido */ } }
  if (language) out.add(language);
  const f = ` ${fold(text)} `;
  for (const [tag, words] of TOPICS) if (words.some((w) => f.includes(w.startsWith(" ") ? w : w))) out.add(tag);
  return [...out].slice(0, 8);
}

export function normalizeTag(t: string) {
  return t.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-").slice(0, 40);
}
