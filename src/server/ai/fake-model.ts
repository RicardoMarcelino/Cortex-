import "server-only";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { parseQuickEntry } from "@/lib/finance/quick-entry";
import { normalize } from "@/lib/finance/text";
import { addDays } from "@/lib/tz";

/**
 * SOMENTE PARA TESTES (CORTEX_AI_PROVIDER=fake): um "modelo" de roteiro fixo, sem rede e sem custo.
 * Lê a última mensagem e chama as MESMAS ferramentas que a IA de verdade chamaria, para os testes
 * conferirem o caminho completo: ferramenta → cartão de confirmação → gravação no banco.
 * Ele nunca grava nada: só propõe, como a IA real.
 */
type Call = { tool: string; input: Record<string, unknown> } | { text: string };

const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 20, text: 20, reasoning: undefined } };

function textOf(content: unknown): string {
  if (!Array.isArray(content)) return typeof content === "string" ? content : "";
  return content.filter((p) => p && (p as { type: string }).type === "text").map((p) => (p as { text: string }).text).join(" ");
}

function decide(prompt: LanguageModelV4CallOptions["prompt"]): Call {
  const system = prompt.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const today = system.match(/Hoje é (\d{4}-\d{2}-\d{2})/)?.[1] ?? new Date().toISOString().slice(0, 10);
  const last = prompt.at(-1);

  // segunda volta: já há resultado de ferramenta → responde com base nele, sem inventar
  if (last?.role === "tool") {
    const r = last.content.find((p) => p.type === "tool-result");
    if (!r || r.type !== "tool-result") return { text: "Pronto." };
    const out = (r.output.type === "json" ? r.output.value : r.output.type === "text" ? r.output.value : null) as Record<string, unknown> | string | null;
    const o = (typeof out === "object" && out) ? out : {};
    if (o.erro) return { text: `Não consegui: ${String(o.erro)}` };
    if (r.toolName === "buscar_memoria") {
      const hits = (o.resultados as { n: number; titulo: string; trecho: string }[] | undefined) ?? [];
      if (!hits.length) return { text: "Não encontrei nada sobre isso na sua memória. Quer que eu anote?" };
      return { text: `Pela sua memória: ${hits[0].trecho} [${hits[0].n}]` + (hits[1] ? ` Veja também "${hits[1].titulo}" [${hits[1].n}].` : "") };
    }
    if (r.toolName === "resumo_financeiro") return { text: `Seu saldo disponível é ${String(o.saldoDisponivelTexto)}. Neste mês: entradas ${String(o.entradasTexto)} e saídas ${String(o.saidasTexto)}.` };
    if (r.toolName === "agenda") {
      const ev = (o.itens as { quando: string; titulo: string }[] | undefined) ?? [];
      return { text: ev.length ? `Próximos compromissos: ${ev.slice(0, 3).map((e) => `${e.titulo} (${e.quando})`).join("; ")}.` : "Sua agenda está livre nesse período." };
    }
    if (r.toolName === "briefing_do_dia" || r.toolName === "relatorio_do_mes") {
      const d = (o.destaques as string[] | undefined) ?? [];
      return { text: d.length ? d.slice(0, 3).join(" ") : "Nada de especial por aqui." };
    }
    if (r.toolName === "caixa_de_entrada") {
      const it = (o.itens as { titulo: string }[] | undefined) ?? [];
      return { text: it.length ? `Você tem ${it.length} item(ns) para organizar. O primeiro é "${it[0].titulo}".` : "Sua caixa de entrada está vazia." };
    }
    if (String(r.toolName).startsWith("propor_")) return { text: "Preparei o cartão de confirmação. Confira os dados e toque em Confirmar: só então eu gravo." };
    return { text: "Pronto." };
  }

  const userText = last?.role === "user" ? textOf(last.content) : "";
  if (system.includes("leitura curta")) {
    const h = userText.match(/"highlights":\[("(?:[^"\\]|\\.)*")/)?.[1];
    return { text: `Leitura do Cortex: ${h ? JSON.parse(h) : "sem destaques neste período."} O resto segue estável.` };
  }
  const hasImage = last?.role === "user" && last.content.some((p) => p.type === "file");
  const n = normalize(userText);

  if (hasImage || /\b(gastei|paguei|comprei|recebi|ganhei)\b/.test(n)) {
    const q = parseQuickEntry(userText, today);
    if (!q.amount) return { text: "Qual foi o valor? Não vou lançar nada sem saber o valor exato." };
    return { tool: "propor_lancamento", input: { tipo: q.type === "INCOME" ? "receita" : "despesa", descricao: q.description || "Lançamento", valor: q.amount, data: q.date ?? today, parcelas: q.installments ?? 1 } };
  }
  if (/\b(tarefa)\b/.test(n)) {
    const proj = userText.match(/(?:no projeto|no|do projeto)\s+([\p{L}\d-]+)\s*$/iu)?.[1] ?? "";
    const titulo = userText.replace(/^.*?tarefa\s*(?:de|para|:)?\s*/i, "").replace(/\s+(?:no projeto|no|do projeto)\s+[\p{L}\d-]+\s*$/iu, "").trim();
    return { tool: "propor_tarefa", input: { projeto: proj, titulo: titulo || "Nova tarefa", prazo: /amanh/.test(n) ? addDays(today, 1) : null } };
  }
  if (/\b(reuniao|marca|marcar|agendar|compromisso)\b/.test(n) && /\b(amanha|hoje|\d{1,2}h|\d{1,2}:\d{2}|as \d{1,2})\b/.test(n)) {
    const day = /amanha/.test(n) ? addDays(today, 1) : today;
    const hm = n.match(/(\d{1,2})(?::(\d{2})|h(\d{2})?)/) ?? n.match(/as (\d{1,2})/);
    const h = hm ? Number(hm[1]) : 9; const m = hm ? Number(hm[2] ?? hm[3] ?? 0) : 0;
    const titulo = userText.replace(/^(marca(r)?|agendar?|marque)\s+(uma\s+)?/i, "").replace(/\s+(amanhã|amanha|hoje).*$/i, "").trim();
    const pad = (x: number) => String(x).padStart(2, "0");
    return { tool: "propor_evento", input: { titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), inicio: `${day}T${pad(h)}:${pad(m)}`, duracaoMinutos: 60 } };
  }
  if (/\b(anota|anote|lembre|guarda|guarde)\b/.test(n)) return { tool: "propor_nota", input: { texto: userText.replace(/^(anota|anote|lembre(-me)?|guarda|guarde)\s*(que|isso|:)?\s*/i, "") } };
  if (/\b(resumo do dia|briefing)\b/.test(n)) return { tool: "briefing_do_dia", input: {} };
  if (/como foi (o |meu )?mes/.test(n)) return { tool: "relatorio_do_mes", input: {} };
  if (/\b(saldo|quanto (eu )?tenho|quanto gastei)\b/.test(n)) return { tool: "resumo_financeiro", input: {} };
  if (/\b(caixa de entrada|organizar)\b/.test(n)) return { tool: "caixa_de_entrada", input: {} };
  if (/\b(agenda|compromissos)\b/.test(n)) return { tool: "agenda", input: { dias: 7 } };
  if (/\b(anotei|memoria|lembra|sobre)\b/.test(n)) return { tool: "buscar_memoria", input: { pergunta: userText.replace(/^.*?(anotei|memória|memoria|sobre)\s*/i, "") || userText } };
  return { text: "Posso ajudar com finanças, agenda, projetos e com a sua memória. Por exemplo: \"gastei 80 de almoço\" ou \"o que eu anotei sobre preço?\"." };
}

function chunks(c: Call): LanguageModelV4StreamPart[] {
  const end: LanguageModelV4StreamPart = { type: "finish", finishReason: { unified: "tool" in c ? "tool-calls" : "stop", raw: undefined }, usage };
  if ("tool" in c) return [{ type: "tool-call", toolCallId: `call_${Math.random().toString(36).slice(2, 10)}`, toolName: c.tool, input: JSON.stringify(c.input) }, end];
  const words = c.text.split(/(?<= )/);
  return [{ type: "text-start", id: "t1" }, ...words.map((w): LanguageModelV4StreamPart => ({ type: "text-delta", id: "t1", delta: w })), { type: "text-end", id: "t1" }, end];
}

export function fakeChatModel() {
  return new MockLanguageModelV4({
    provider: "cortex-fake",
    modelId: "cortex-roteiro-de-teste",
    doStream: async (options) => ({ stream: simulateReadableStream({ chunks: chunks(decide(options.prompt)), chunkDelayInMs: 15 }) }),
    doGenerate: async (options) => {
      const c = decide(options.prompt);
      return { content: "tool" in c ? [{ type: "tool-call", toolCallId: "call_1", toolName: c.tool, input: JSON.stringify(c.input) }] : [{ type: "text", text: c.text }], finishReason: { unified: "tool" in c ? "tool-calls" : "stop", raw: undefined }, usage, warnings: [] };
    },
  });
}
