// Assistente com IA num banco de TESTE, com o modelo de roteiro (CORTEX_AI_PROVIDER=fake, sem rede):
//   DATABASE_URL=... CORTEX_AI_PROVIDER=fake npx tsx --conditions=react-server tests/assistant.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";

process.env.CORTEX_AI_PROVIDER = "fake";
process.env.EMBEDDINGS_PROVIDER = "fake";
let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }

async function main() {
  const { db } = await import("../src/server/db");
  const A = await import("../src/server/domain/assistant/actions");
  const C = await import("../src/server/domain/assistant/conversations");
  const { buildTools } = await import("../src/server/ai/tools");
  const { chatModel } = await import("../src/server/ai/models");
  const { generateText, isStepCount } = await import("ai");
  const { todayIn } = await import("../src/lib/tz");

  const u = await db.user.create({ data: { email: `ai-${Date.now()}@teste.dev`, timezone: "America/Sao_Paulo" } });
  const x = await db.user.create({ data: { email: `aix-${Date.now()}@teste.dev` } });
  const today = todayIn("America/Sao_Paulo");
  const acc = await db.financialAccount.create({ data: { userId: u.id, name: "Itaú corrente", type: "CHECKING", openingBalance: "1000.00", openingDate: new Date(`${today.slice(0, 8)}01T00:00:00Z`) } });
  const conv = await C.createConversation(u.id);
  const ctx = { userId: u.id, timezone: "America/Sao_Paulo", today, conversationId: conv.id };
  const txCount = () => db.transaction.count({ where: { userId: u.id, deletedAt: null } });

  await t("proposta não grava nada: só cria o cartão aguardando confirmação", async () => {
    const card = await A.proposeTransaction(ctx, { tipo: "despesa", descricao: "Almoço", valor: 45.9 });
    assert.equal(card.status, "aguardando");
    assert.ok(card.linhas.some((l) => l.value === "Itaú corrente"), "única conta escolhida sozinha");
    assert.equal(await txCount(), 0);
    const a = await db.assistantAction.findUniqueOrThrow({ where: { id: card.actionId } });
    assert.equal(a.status, "AWAITING_CONFIRMATION"); assert.ok(a.expiresAt);
  });

  await t("confirmar grava uma única vez, mesmo com dois toques ao mesmo tempo", async () => {
    const card = await A.proposeTransaction(ctx, { tipo: "despesa", descricao: "Combustível", valor: 150, cartao: "inexistente" });
    assert.ok(card.avisos.some((w) => w.includes("cartão")));
    const before = await txCount();
    const [r1, r2] = await Promise.all([A.confirmAction(u.id, card.actionId), A.confirmAction(u.id, card.actionId)]);
    assert.equal(await txCount(), before + 1);
    const done = await A.confirmAction(u.id, card.actionId);
    assert.equal(done.status, "gravado"); assert.ok(done.link?.startsWith("/financas?mes="));
    assert.equal(await txCount(), before + 1);
    assert.ok([r1.status, r2.status].includes("gravado"));
    const a = await db.assistantAction.findUniqueOrThrow({ where: { id: card.actionId } });
    const res = a.result as { entityId: string };
    const tx = await db.transaction.findUniqueOrThrow({ where: { id: res.entityId } });
    assert.equal(Number(tx.amount), 150); assert.equal(tx.accountId, acc.id); assert.equal(tx.notes, "Lançado pelo Cortex Assistant");
    assert.equal(await db.auditLog.count({ where: { userId: u.id, action: "assistant.action.executed", actor: "ASSISTANT" } }), 1);
  });

  await t("cancelado não grava e não pode mais ser confirmado", async () => {
    const card = await A.proposeTransaction(ctx, { tipo: "receita", descricao: "Comissão", valor: 2300 });
    const c = await A.cancelAction(u.id, card.actionId);
    assert.equal(c.status, "cancelado");
    await assert.rejects(A.confirmAction(u.id, card.actionId), A.ActionError);
    assert.equal(await db.transaction.count({ where: { userId: u.id, type: "INCOME" } }), 0);
  });

  await t("proposta vencida não grava", async () => {
    const card = await A.proposeNote(ctx, { texto: "ideia velha" });
    await db.assistantAction.update({ where: { id: card.actionId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await assert.rejects(A.confirmAction(u.id, card.actionId), /expirou/);
    assert.equal(await db.note.count({ where: { userId: u.id, title: { contains: "ideia velha" } } }), 0);
  });

  await t("outro usuário não confirma nem cancela a proposta de ninguém", async () => {
    const card = await A.proposeNote(ctx, { texto: "segredo" });
    await assert.rejects(A.confirmAction(x.id, card.actionId), A.ActionError);
    await assert.rejects(A.cancelAction(x.id, card.actionId), A.ActionError);
    assert.equal((await db.assistantAction.findUniqueOrThrow({ where: { id: card.actionId } })).status, "AWAITING_CONFIRMATION");
  });

  await t("validações: valor, data, projeto desconhecido e parcelas de receita", async () => {
    await assert.rejects(A.proposeTransaction(ctx, { tipo: "despesa", descricao: "x", valor: 0 }), /Valor/);
    await assert.rejects(A.proposeTransaction(ctx, { tipo: "despesa", descricao: "x", valor: 10, data: "2019-01-01" }), /Data/);
    await assert.rejects(A.proposeTransaction(ctx, { tipo: "receita", descricao: "x", valor: 10, parcelas: 3 }), /parceladas/);
    await assert.rejects(A.proposeTask(ctx, { projeto: "nada", titulo: "x" }), /projeto/i);
    await assert.rejects(A.proposeEvent(ctx, { titulo: "x", inicio: "amanhã" }), /inválida/);
  });

  await t("evento, tarefa, nota e organização gravam no módulo certo depois de confirmar", async () => {
    const tomorrow = (await import("../src/lib/tz")).addDays(today, 1);
    const ev = await A.confirmAction(u.id, (await A.proposeEvent(ctx, { titulo: "Reunião com cliente", inicio: `${tomorrow}T10:00`, duracaoMinutos: 30 })).actionId);
    assert.equal(ev.status, "gravado");
    const e = await db.event.findFirstOrThrow({ where: { userId: u.id, title: "Reunião com cliente" } });
    assert.equal(e.endAt!.getTime() - e.startAt.getTime(), 30 * 60_000);
    assert.equal(e.startAt.toISOString(), new Date(`${tomorrow}T13:00:00Z`).toISOString(), "10:00 em São Paulo = 13:00 UTC");
    const p = await db.project.create({ data: { userId: u.id, slug: "nutridiet", name: "NutriDiet" } });
    const tk = await A.confirmAction(u.id, (await A.proposeTask(ctx, { projeto: "nutri", titulo: "Revisar cardápio", prazo: tomorrow, prioridade: "alta" })).actionId);
    assert.equal(tk.status, "gravado"); assert.ok(tk.link?.startsWith("/projetos/nutridiet/tarefa/"));
    assert.equal((await db.task.findFirstOrThrow({ where: { projectId: p.id } })).priority, "HIGH");
    const nt = await A.confirmAction(u.id, (await A.proposeNote(ctx, { texto: "ideia: cliente prefere WhatsApp #clientes" })).actionId);
    const note = await db.note.findFirstOrThrow({ where: { id: nt.link!.split("/").pop() } });
    assert.equal(note.inInbox, true); assert.equal(note.type, "IDEA");
    const org = await A.confirmAction(u.id, (await A.proposeOrganize(ctx, { notaId: note.id, tipo: "NOTE", etiquetas: ["Clientes", "WhatsApp"] })).actionId);
    assert.equal(org.status, "gravado");
    assert.equal((await db.note.findUniqueOrThrow({ where: { id: note.id } })).inInbox, false);
    await assert.rejects(A.proposeOrganize({ ...ctx, userId: x.id }, { notaId: note.id, tipo: "NOTE", etiquetas: [] }), A.ActionError);
  });

  await t("a IA (roteiro) usa as ferramentas e nunca diz que gravou", async () => {
    const tools = buildTools(ctx);
    const r = await generateText({ model: chatModel(), system: `Hoje é ${today}.`, prompt: "gastei 32,50 de padaria hoje", tools, stopWhen: isStepCount(3) });
    const call = r.steps[0].toolCalls[0];
    assert.equal(call.toolName, "propor_lancamento");
    assert.equal((call.input as { valor: number }).valor, 32.5);
    assert.match(r.text, /Confirmar/); assert.doesNotMatch(r.text, /lancei|foi lançado|gravei|salvei/i);
    assert.equal(await db.transaction.count({ where: { userId: u.id, description: { contains: "adaria" } } }), 0);
    const s = await generateText({ model: chatModel(), system: `Hoje é ${today}.`, prompt: "quanto tenho de saldo?", tools, stopWhen: isStepCount(3) });
    assert.match(s.text, /R\$\s?850,00/, "1.000 de abertura − 150 de combustível");
    const sem = await generateText({ model: chatModel(), system: `Hoje é ${today}.`, prompt: "gastei de almoço", tools, stopWhen: isStepCount(3) });
    assert.equal(sem.steps[0].toolCalls.length, 0, "sem valor: pergunta, não inventa");
  });

  await t("conversa: status real dos cartões, imagens não ficam no banco, dono isolado", async () => {
    const card = await A.proposeNote(ctx, { texto: "anotar depois" });
    const msgs = [
      { id: "m-u1", role: "user" as const, parts: [{ type: "text" as const, text: "anota isso" }, { type: "file" as const, mediaType: "image/png", url: "data:image/png;base64,AAAA", filename: "nota.png" }] },
      { id: "m-a1", role: "assistant" as const, parts: [{ type: "tool-propor_nota", toolCallId: "c1", state: "output-available", input: { texto: "anotar depois" }, output: { ...card } }] },
    ] as unknown as import("ai").UIMessage[];
    await C.saveMessages(u.id, conv.id, msgs);
    const stored = await db.message.findUniqueOrThrow({ where: { id: "m-u1" } });
    assert.ok(!JSON.stringify(stored.parts).includes("base64"), "foto não é guardada");
    assert.match(JSON.stringify(stored.parts), /imagem enviada: nota\.png/);
    assert.equal((await db.conversation.findUniqueOrThrow({ where: { id: conv.id } })).title, "anota isso");
    await A.cancelAction(u.id, card.actionId);
    const live = await C.withLiveActions(u.id, await C.loadMessages(u.id, conv.id));
    const part = live.messages.find((m) => m.id === "m-a1")!.parts[0] as unknown as { output: { status: string } };
    assert.equal(part.output.status, "cancelado", "a IA vê o status verdadeiro");
    assert.equal(await C.ownedConversation(x.id, conv.id), null);
    assert.equal((await C.loadMessages(x.id, conv.id)).length, 0);
  });

  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(async () => { const { db } = await import("../src/server/db"); await db.$disconnect(); });
