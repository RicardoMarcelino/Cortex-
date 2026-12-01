import { normalize } from "./text";

/** Palavras que indicam cada categoria padrão (nome normalizado → termos). */
const SYNONYMS: Record<string, string[]> = {
  combustivel: ["gasolina", "etanol", "alcool", "diesel", "posto", "shell", "ipiranga", "petrobras", "br mania", "abastec"],
  alimentacao: ["mercado", "supermercado", "almoco", "jantar", "cafe", "lanche", "restaurante", "ifood", "padaria", "comida", "feira", "carrefour", "assai", "atacadao", "pao de acucar", "rappi", "burger", "pizza"],
  transporte: ["uber", "99 ", "99app", "onibus", "metro", "taxi", "estacionamento", "pedagio", "sem parar", "conectcar", "veloe", "trem", "bilhete unico"],
  moradia: ["aluguel", "condominio", "luz", "energia", "enel", "light", "cemig", "sabesp", "agua", "gas", "comgas", "iptu"],
  saude: ["farmacia", "drogasil", "droga raia", "pague menos", "remedio", "medico", "consulta", "exame", "unimed", "amil", "dentista", "hospital", "laboratorio"],
  educacao: ["curso", "livro", "faculdade", "escola", "mensalidade", "udemy", "alura", "hotmart"],
  lazer: ["cinema", "show", "viagem", "bar", "passeio", "ingresso", "steam", "playstation"],
  assinaturas: ["assinatura", "spotify", "netflix", "prime video", "amazon prime", "disney", "hbo", "max ", "youtube", "icloud", "google one", "chatgpt", "openai", "claude", "anthropic", "internet", "vivo", "claro", "tim ", "oi "],
  "impostos e taxas": ["imposto", "ipva", "iptu", "taxa", "tarifa", "iof", "darf", "das ", "multa"],
  salario: ["salario", "folha", "holerite", "pagamento de salario"],
  comissoes: ["comissao", "comissoes", "bonus", "premiacao", "plr"],
  vendas: ["venda", "vendi", "cliente"],
  rendimentos: ["rendimento", "juros", "dividendo", "cdb", "tesouro"],
};

type Cat = { id: string; name: string; kind: string };

/**
 * Sugere a categoria de um lançamento.
 * 1º: o que você já usou para a mesma descrição (histórico).  2º: nome da categoria no texto.  3º: sinônimos.
 */
export function suggestCategory(description: string, kind: "INCOME" | "EXPENSE", categories: Cat[], history?: Map<string, string>, key?: string): Cat | null {
  const own = categories.filter((c) => c.kind === kind);
  if (history && key) {
    const id = history.get(key);
    const hit = own.find((c) => c.id === id);
    if (hit) return hit;
  }
  const d = ` ${normalize(description)} `;
  const direct = own.find((c) => d.includes(normalize(c.name)));
  if (direct) return direct;
  for (const c of own) {
    const words = SYNONYMS[normalize(c.name)] ?? [];
    if (words.some((w) => d.includes(w))) return c;
  }
  return null;
}
