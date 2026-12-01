import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/server/db";
import { money, dateBR, timeIn } from "@/lib/format";
import { addDays, startOfDayIn } from "@/lib/tz";
import { searchMemory } from "@/server/domain/memory/search";
import { availableBalance, monthTotals } from "@/server/domain/finance-summary";
import { occurrences } from "@/server/domain/agenda/events";
import { buildDailyBriefing, buildMonthlyFinance } from "@/server/domain/reports/build";
import { ActionError, proposeEvent, proposeNote, proposeOrganize, proposeTask, proposeTransaction } from "@/server/domain/assistant/actions";

export type ToolCtx = { userId: string; timezone: string; today: string; conversationId: string };

/** Erros de validação voltam para a IA como texto, para ela explicar ou perguntar; nunca viram "feito". */
async function safe<T>(fn: () => Promise<T>): Promise<T | { erro: string }> {
  try { return await fn(); } catch (e) {
    if (e instanceof ActionError) return { erro: e.message };
    console.error("[cortex] ferramenta falhou", e);
    return { erro: "Falha interna ao executar a ferramenta." };
  }
}

const MEM_TYPES = ["NOTE", "IDEA", "LINK", "SNIPPET", "PROMPT", "SUMMARY", "GLOSSARY", "VOICE", "DOCUMENT"] as const;

export function buildTools(ctx: ToolCtx) {
  return {
    buscar_memoria: tool({
      description: "Busca nas notas, links, códigos, prompts, resumos e arquivos do usuário. Use antes de responder qualquer pergunta sobre algo que ele anotou. Cite as fontes como [n].",
      inputSchema: z.object({ pergunta: z.string().min(1).max(300).describe("O que procurar, em poucas palavras") }),
      execute: async ({ pergunta }) => safe(async () => {
        const { hits, semantic } = await searchMemory(ctx.userId, pergunta, { limit: 5 });
        return {
          busca: semantic ? "texto e significado" : "texto",
          resultados: hits.map((h, i) => ({ n: i + 1, id: h.id, titulo: h.title, tipo: h.type, trecho: h.passage.map((p) => p.t).join("").slice(0, 500), link: `/memoria/${h.id}` })),
        };
      }),
    }),

    resumo_financeiro: tool({
      description: "Saldo disponível, entradas e saídas do mês e contas a vencer nos próximos 7 dias. Somente leitura, com os números reais do banco.",
      inputSchema: z.object({}),
      execute: async () => safe(async () => {
        const [bal, month, bills] = await Promise.all([
          availableBalance(ctx.userId), monthTotals(ctx.userId, ctx.today),
          db.bill.findMany({ where: { userId: ctx.userId, deletedAt: null, status: { in: ["PENDING", "OVERDUE"] }, dueDate: { lte: new Date(`${addDays(ctx.today, 7)}T00:00:00Z`) } }, orderBy: { dueDate: "asc" }, take: 8, select: { description: true, amount: true, dueDate: true } }),
        ]);
        return {
          saldoDisponivel: bal.total, saldoDisponivelTexto: money(bal.total), contas: bal.accounts,
          entradasTexto: money(month.income), saidasTexto: money(month.expense), aReceberTexto: money(month.pendingIncome), aPagarTexto: money(month.pendingExpense),
          contasAVencer: bills.map((b) => ({ descricao: b.description, valor: money(Number(b.amount)), vence: dateBR(b.dueDate.toISOString().slice(0, 10)) })),
        };
      }),
    }),

    agenda: tool({
      description: "Compromissos dos próximos dias (eventos, com repetições). Somente leitura.",
      inputSchema: z.object({ dias: z.number().int().min(1).max(31).default(7) }),
      execute: async ({ dias }) => safe(async () => {
        const from = startOfDayIn(ctx.today, ctx.timezone);
        const list = await occurrences(ctx.userId, from, new Date(from.getTime() + dias * 86_400_000));
        return { itens: list.slice(0, 20).map((e) => ({ titulo: e.title, quando: e.allDay ? `${dateBR(e.start.toISOString().slice(0, 10))} (dia todo)` : `${dateBR(e.start.toISOString().slice(0, 10))} ${timeIn(e.start, ctx.timezone)}`, local: e.location, projeto: e.project?.name ?? null })) };
      }),
    }),

    briefing_do_dia: tool({
      description: "Resumo do dia de hoje: compromissos (com as notas da Memória que ajudam a preparar cada um), tarefas, contas a vencer, saldo e pendências. Somente leitura.",
      inputSchema: z.object({}),
      execute: async () => safe(async () => {
        const b = await buildDailyBriefing(ctx.userId, ctx.today, ctx.timezone);
        return { destaques: b.highlights, compromissos: b.events.map((e) => ({ hora: e.time, titulo: e.title, local: e.location, preparar: e.related.map((n) => ({ titulo: n.title, link: `/memoria/${n.id}` })) })), tarefasHoje: b.tasks.today.length, tarefasAtrasadas: b.tasks.overdue.length, contas: b.bills.map((x) => ({ descricao: x.description, valor: money(x.amount), dias: x.days })) };
      }),
    }),

    relatorio_do_mes: tool({
      description: "Relatório financeiro de um mês: entradas, saídas, resultado, categorias, maiores gastos e comparação com o mês anterior. Somente leitura. Use para 'como foi meu mês'.",
      inputSchema: z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/).describe("AAAA-MM; o mês atual se ele não disse").optional() }),
      execute: async ({ mes }) => safe(async () => {
        const m = await buildMonthlyFinance(ctx.userId, mes ? `${mes}-01` : ctx.today, ctx.today);
        return { mes: m.monthLabel, destaques: m.highlights, entradas: money(m.income), saidas: money(m.expense), resultado: money(m.result), categorias: m.categories.slice(0, 5).map((c) => ({ nome: c.name, valor: money(c.amount), parte: `${c.share}%` })), maioresGastos: m.topExpenses.map((t) => ({ descricao: t.description, valor: money(t.amount), data: t.date })) };
      }),
    }),

    caixa_de_entrada: tool({
      description: "Itens da caixa de entrada da Memória que ainda não foram organizados. Use para sugerir tipo e etiquetas.",
      inputSchema: z.object({}),
      execute: async () => safe(async () => {
        const notes = await db.note.findMany({ where: { userId: ctx.userId, deletedAt: null, inInbox: true }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, title: true, type: true, content: true } });
        return { itens: notes.map((n) => ({ id: n.id, titulo: n.title, tipo: n.type, trecho: n.content.slice(0, 200) })) };
      }),
    }),

    propor_lancamento: tool({
      description: "PROPÕE uma despesa ou receita que o usuário DISSE ou mostrou num comprovante. Não grava: mostra um cartão para ele confirmar. Nunca invente valores; se faltar o valor, pergunte.",
      inputSchema: z.object({
        tipo: z.enum(["despesa", "receita"]), descricao: z.string().min(1).max(140), valor: z.number().positive(),
        data: z.string().describe("AAAA-MM-DD; hoje se ele não disse").optional(),
        categoria: z.string().max(60).optional(), conta: z.string().max(60).optional(), cartao: z.string().max(60).optional(),
        parcelas: z.number().int().min(1).max(48).optional(), projeto: z.string().max(80).optional(),
      }),
      execute: async (i, { toolCallId }) => safe(() => proposeTransaction({ ...ctx, toolCallId }, i)),
    }),

    propor_evento: tool({
      description: "PROPÕE um evento na agenda. Não grava: mostra um cartão para confirmar.",
      inputSchema: z.object({
        titulo: z.string().min(1).max(140), inicio: z.string().describe("AAAA-MM-DDTHH:MM no fuso do usuário; só AAAA-MM-DD se for dia todo"),
        duracaoMinutos: z.number().int().min(5).max(1440).optional(), diaTodo: z.boolean().optional(), local: z.string().max(200).optional(),
      }),
      execute: async (i, { toolCallId }) => safe(() => proposeEvent({ ...ctx, toolCallId }, i)),
    }),

    propor_tarefa: tool({
      description: "PROPÕE uma tarefa num projeto. Não grava: mostra um cartão para confirmar.",
      inputSchema: z.object({
        projeto: z.string().min(1).max(80), titulo: z.string().min(1).max(160),
        prazo: z.string().describe("AAAA-MM-DD").optional().nullable(), prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
      }),
      execute: async (i, { toolCallId }) => safe(() => proposeTask({ ...ctx, toolCallId }, i)),
    }),

    propor_nota: tool({
      description: "PROPÕE guardar um texto na Memória (vai para a caixa de entrada). Não grava: mostra um cartão para confirmar.",
      inputSchema: z.object({ texto: z.string().min(1).max(5000) }),
      execute: async (i, { toolCallId }) => safe(() => proposeNote({ ...ctx, toolCallId }, i)),
    }),

    propor_organizacao: tool({
      description: "PROPÕE organizar um item da caixa de entrada (tipo e etiquetas). Use o id que veio de caixa_de_entrada. Não grava: mostra um cartão.",
      inputSchema: z.object({ notaId: z.string().min(1).max(40), tipo: z.enum(MEM_TYPES), etiquetas: z.array(z.string().max(40)).max(8) }),
      execute: async (i, { toolCallId }) => safe(() => proposeOrganize({ ...ctx, toolCallId }, i)),
    }),
  };
}

export type CortexTools = ReturnType<typeof buildTools>;

export function systemPrompt(o: { firstName: string; today: string; timezone: string; weekday: string }) {
  return [
    `Você é o Cortex, o segundo cérebro digital de ${o.firstName}. Responda em português do Brasil, curto, claro e amigável.`,
    `Hoje é ${o.today} (${o.weekday}), fuso ${o.timezone}. Datas relativas ("amanhã", "sexta") são calculadas a partir de hoje.`,
    "",
    "REGRAS QUE VOCÊ NUNCA QUEBRA:",
    "1. Você NÃO grava nada sozinho. Para lançar, agendar, criar tarefa, anotar ou organizar, use a ferramenta propor_* correspondente: ela mostra um cartão e SÓ o toque do usuário em Confirmar grava.",
    "2. Nunca diga que algo foi feito, lançado, agendado ou salvo. Diga que preparou o cartão para ele confirmar. O cartão mostra \"Gravado\" quando o banco confirmar.",
    "3. Nunca invente movimentações financeiras, valores, datas ou fatos. Só proponha um lançamento que o usuário disse ou que está legível num comprovante enviado. Se faltar o valor, pergunte.",
    "4. Transferências, pagamentos, exclusões e operações financeiras externas você não faz: explique que ele faz pela tela de Finanças.",
    "5. Para perguntas sobre o que ele anotou, use buscar_memoria e responda só com o que veio dela, citando as fontes como [1], [2]. Se não achar, diga que não achou.",
    "6. Para números de finanças e agenda, use resumo_financeiro, agenda, briefing_do_dia ou relatorio_do_mes. Nunca chute números.",
    "7. Se uma ferramenta devolver \"erro\", explique o problema ou faça a pergunta que falta.",
    "8. Comprovante ou nota fiscal em foto: leia valor total, data e estabelecimento e use propor_lancamento. Se não der para ler com certeza, diga o que não ficou legível.",
    "Sem markdown pesado: frases curtas e, se precisar, listas simples com hífen.",
  ].join("\n");
}
