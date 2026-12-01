import "server-only";
import { db, dbForUser } from "@/server/db";
import { addDays, addMonths, monthStart, startOfDayIn, todayIn } from "@/lib/tz";

/**
 * [DADOS DE DEMONSTRAÇÃO]: lançamentos, contas, compromissos e tarefas fictícios,
 * todos com isDemo = true, para visualizar o dashboard antes dos cadastros reais.
 * Não altera nada que já existe (projetos e categorias reais são só referenciados).
 */
export async function createDemoData(userId: string): Promise<{ created: number }> {
  const scoped = dbForUser(userId);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const tz = user.timezone;
  const today = todayIn(tz);
  const m0 = monthStart(today);
  const prev = addMonths(today, -1);
  // dia do mês atual sem passar de hoje (lançamentos "já aconteceram")
  const inMonth = (n: number) => { const d = addDays(m0, n); return d > today ? today : d; };
  const D = (iso: string) => new Date(iso);

  const cats = await scoped.category.findMany({ select: { id: true, name: true } });
  const cat = (name: string) => cats.find((c) => c.name === name)?.id ?? null;
  const projects = await scoped.project.findMany({ where: { deletedAt: null }, select: { id: true, slug: true } });
  const proj = (slug: string) => projects.find((p) => p.slug === slug)?.id ?? null;

  return db.$transaction(async (tx) => {
    const base = { userId, isDemo: true };
    const main = await tx.financialAccount.create({ data: { ...base, name: "Conta principal", type: "CHECKING", institution: "Banco demo", openingBalance: "4200.00", openingDate: D(prev) } });
    const wallet = await tx.financialAccount.create({ data: { ...base, name: "Carteira", type: "WALLET", openingBalance: "300.00", openingDate: D(prev) } });
    const card = await tx.creditCard.create({ data: { ...base, name: "Cartão demo", closingDay: 5, dueDay: 12, limitAmount: "8000.00", paymentAccountId: main.id } });

    const tr = (o: { type: "INCOME" | "EXPENSE"; description: string; amount: string; date: string; status?: "PAID" | "PENDING"; category?: string; account?: string | null; card?: string | null; project?: string | null; incomeKind?: "SALARY" | "COMMISSION" | "OTHER" }) => ({
      ...base, type: o.type, description: o.description, amount: o.amount, date: D(o.date), status: o.status ?? "PAID",
      categoryId: o.category ? cat(o.category) : null, accountId: o.card ? null : (o.account ?? main.id), creditCardId: o.card ?? null,
      projectId: o.project ?? null, incomeKind: o.incomeKind ?? null, source: "MANUAL" as const,
    });

    const txs = await tx.transaction.createMany({ data: [
      // mês anterior: base de comparação
      tr({ type: "INCOME", description: "Salário", amount: "6500.00", date: addDays(prev, 4), category: "Salário", incomeKind: "SALARY" }),
      tr({ type: "EXPENSE", description: "Aluguel", amount: "2100.00", date: addDays(prev, 9), category: "Moradia" }),
      tr({ type: "EXPENSE", description: "Mercado", amount: "900.00", date: addDays(prev, 14), category: "Alimentação" }),
      tr({ type: "EXPENSE", description: "Combustível", amount: "300.00", date: addDays(prev, 19), category: "Combustível" }),
      // mês atual
      tr({ type: "INCOME", description: "Salário", amount: "6500.00", date: inMonth(4), category: "Salário", incomeKind: "SALARY" }),
      tr({ type: "INCOME", description: "Comissões de vendas", amount: "2300.00", date: inMonth(9), category: "Comissões", incomeKind: "COMMISSION" }),
      tr({ type: "INCOME", description: "Projeto freelance", amount: "1500.00", date: inMonth(20), status: "PENDING", category: "Outras receitas" }),
      tr({ type: "EXPENSE", description: "Aluguel", amount: "2100.00", date: inMonth(9), category: "Moradia" }),
      tr({ type: "EXPENSE", description: "Mercado", amount: "640.35", date: inMonth(11), category: "Alimentação" }),
      tr({ type: "EXPENSE", description: "Combustível", amount: "150.00", date: inMonth(15), category: "Combustível", account: wallet.id }),
      tr({ type: "EXPENSE", description: "Restaurante", amount: "280.00", date: inMonth(17), status: "PENDING", category: "Alimentação", card: card.id }),
      tr({ type: "EXPENSE", description: "Domínio e hospedagem NutriDiet", amount: "189.90", date: inMonth(12), category: "Projetos e empresas", project: proj("nutridiet"), card: card.id, status: "PENDING" }),
      tr({ type: "EXPENSE", description: "Academia", amount: "129.90", date: inMonth(21), status: "PENDING", category: "Saúde" }),
    ] });

    const bills = await tx.bill.createMany({ data: [
      { ...base, description: "Internet fibra", amount: "119.90", dueDate: D(addDays(today, -2)), categoryId: cat("Assinaturas"), accountId: main.id },
      { ...base, description: "Energia elétrica", amount: "287.40", dueDate: D(today), categoryId: cat("Moradia"), accountId: main.id },
      { ...base, description: "Condomínio", amount: "650.00", dueDate: D(addDays(today, 3)), categoryId: cat("Moradia"), accountId: main.id },
      { ...base, description: "IPVA (parcela)", amount: "1240.00", dueDate: D(addDays(today, 12)), categoryId: cat("Impostos e taxas"), accountId: main.id },
    ] });

    const at = (iso: string, hh: number, mm = 0) => new Date(startOfDayIn(iso, tz).getTime() + (hh * 60 + mm) * 60_000);
    const nextHour = new Date(Math.ceil((Date.now() + 60 * 60_000) / 3_600_000) * 3_600_000);
    const events = await tx.event.createMany({ data: [
      { ...base, title: "Reunião de resultados", startAt: nextHour, endAt: new Date(nextHour.getTime() + 60 * 60_000), priority: "HIGH", context: "PROFESSIONAL", location: "Loja", projectId: null },
      { ...base, title: "Revisão do NutriDiet", startAt: at(addDays(today, 1), 10), endAt: at(addDays(today, 1), 11), priority: "MEDIUM", context: "PROFESSIONAL", projectId: proj("nutridiet") },
      { ...base, title: "Aniversário da família", startAt: startOfDayIn(addDays(today, 3), tz), allDay: true, priority: "HIGH", context: "PERSONAL", isImportantDate: true },
      { ...base, title: "Treino na academia", startAt: at(addDays(today, 5), 19, 30), endAt: at(addDays(today, 5), 20, 30), priority: "LOW", context: "PERSONAL", rrule: "FREQ=WEEKLY" },
    ] });

    const tasks = await tx.task.createMany({ data: [
      { ...base, projectId: proj("nutridiet"), title: "Definir planos de assinatura", priority: "URGENT", dueDate: D(addDays(today, -2)) },
      { ...base, projectId: proj("nutridiet"), title: "Protótipo da tela de metas", priority: "HIGH", status: "IN_PROGRESS", dueDate: D(addDays(today, 2)) },
      { ...base, projectId: proj("nutridiet"), title: "Validar cardápio com nutricionista", status: "DONE", completedAt: new Date() },
      { ...base, projectId: proj("radar-financeiro"), title: "Mapear fontes de dados", status: "DONE", completedAt: new Date() },
      { ...base, projectId: proj("radar-financeiro"), title: "Desenhar o radar de gastos", priority: "HIGH", dueDate: D(addDays(today, 5)) },
      { ...base, projectId: proj("projeto-sexta-feira"), title: "Lista de comandos de voz", priority: "MEDIUM" },
      { ...base, projectId: proj("apps-e-negocios-digitais"), title: "Pesquisar ferramentas no-code", priority: "LOW" },
    ] });

    const NOTES = [
      { type: "IDEA", title: "App que lembra a revisão do carro pelo km", content: "Usuário informa o km atual; o app avisa revisão, troca de óleo e pneus. #carros", tags: ["carros", "negócios"], inInbox: true },
      { type: "PROMPT", title: "Resposta para objeção de preço", content: "Aja como um vendedor consultivo. O cliente disse: {{objecao}}. Responda com empatia, mostre custo total de uso e proponha um test drive.", tags: ["vendas", "ia"] },
      { type: "SNIPPET", title: "Leads do mês por marca", content: "SELECT marca, count(*) AS leads\nFROM leads\nWHERE criado_em >= date_trunc('month', now())\nGROUP BY marca\nORDER BY leads DESC;", language: "sql", tags: ["sql", "vendas"] },
      { type: "GLOSSARY", title: "CAC", content: "Custo de aquisição de cliente: quanto se gasta em marketing e vendas para conquistar um cliente.", tags: ["marketing", "negócios"] },
      { type: "SUMMARY", title: "Follow-up que funciona", content: "Retomar em até 24 h, citar algo da conversa anterior e terminar com uma pergunta simples. Ver também [[Resposta para objeção de preço]].", sourceRef: "anotações de treinamento", tags: ["vendas"] },
      { type: "LINK", title: "Documentação do Next.js", content: "Referência do App Router.", url: "https://nextjs.org/docs", tags: ["programação", "documentação"], projectId: proj("apps-e-negocios-digitais") },
    ] as const;
    for (const n of NOTES) {
      const { tags, ...data } = n;
      const note = await tx.note.create({ data: { ...base, ...data } as never });
      for (const name of tags) { const tag = await tx.tag.upsert({ where: { userId_name: { userId, name } }, create: { userId, name }, update: {} }); await tx.noteTag.create({ data: { noteId: note.id, tagId: tag.id } }); }
    }

    await tx.auditLog.create({ data: { userId, actor: "USER", action: "demo.create", entityType: "Demo", after: { transactions: txs.count, bills: bills.count, events: events.count, tasks: tasks.count, notes: NOTES.length } } });
    return { created: 3 + txs.count + bills.count + events.count + tasks.count + NOTES.length };
  });
}

/** Apaga SOMENTE o que foi marcado como demonstração. Dados reais não são tocados. */
export async function clearDemoData(userId: string): Promise<{ removed: number }> {
  return db.$transaction(async (tx) => {
    const w = { userId, isDemo: true };
    const counts = await Promise.all([
      tx.transaction.deleteMany({ where: w }),
      tx.bill.deleteMany({ where: w }),
      tx.event.deleteMany({ where: w }),
      tx.task.deleteMany({ where: w }),
      tx.installmentPlan.deleteMany({ where: w }),
      tx.recurringRule.deleteMany({ where: w }),
      tx.note.deleteMany({ where: w }),
      tx.investment.deleteMany({ where: w }),
      tx.financialGoal.deleteMany({ where: w }),
      tx.asset.deleteMany({ where: w }),
      tx.debt.deleteMany({ where: w }),
    ]);
    const after = await Promise.all([
      tx.creditCard.deleteMany({ where: w }),
      tx.financialAccount.deleteMany({ where: w }),
    ]);
    const removed = [...counts, ...after].reduce((s, c) => s + c.count, 0);
    await tx.auditLog.create({ data: { userId, actor: "USER", action: "demo.clear", entityType: "Demo", after: { removed } } });
    return { removed };
  });
}
