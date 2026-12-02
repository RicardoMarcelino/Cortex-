// Backup completo dos dados num banco de TESTE:
//   DATABASE_URL=... npx tsx --conditions=react-server tests/backup.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";

let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }

async function main() {
  const { db } = await import("../src/server/db");
  const { buildBackup, toJson } = await import("../src/server/domain/export/export-all");

  const stamp = Date.now();
  const u = await db.user.create({ data: { email: `bk-${stamp}@teste.dev`, name: "Ana Teste", timezone: "America/Sao_Paulo" } });
  const x = await db.user.create({ data: { email: `bkx-${stamp}@teste.dev`, name: "Outra Pessoa" } });

  const acc = await db.financialAccount.create({ data: { userId: u.id, name: "Conta Ana", type: "CHECKING", openingBalance: "100.00", openingDate: new Date() } });
  await db.transaction.create({ data: { userId: u.id, accountId: acc.id, type: "EXPENSE", description: "Mercado Ana", amount: "42.50", date: new Date(), status: "PAID" } });
  const gone = await db.transaction.create({ data: { userId: u.id, accountId: acc.id, type: "EXPENSE", description: "Apagado Ana", amount: "1.00", date: new Date(), status: "PAID", deletedAt: new Date() } });
  await db.project.create({ data: { userId: u.id, slug: `p-${stamp}`, name: "Projeto Ana", status: "PLANNING" } });
  const note = await db.note.create({ data: { userId: u.id, type: "NOTE", title: "Nota Ana", content: "conteúdo secreto da Ana", fileKey: "uploads/segredo-interno.pdf" } });
  const tag = await db.tag.create({ data: { userId: u.id, name: `tag-${stamp}` } });
  await db.noteTag.create({ data: { noteId: note.id, tagId: tag.id } });
  await db.integration.create({ data: { userId: u.id, provider: "GOOGLE_CALENDAR", externalAccount: "ana@gmail.test", accessTokenEnc: "TOKEN-CIFRADO-ACCESS", refreshTokenEnc: "TOKEN-CIFRADO-REFRESH" } });
  await db.pushSubscription.create({ data: { userId: u.id, endpoint: `https://push.teste/bk/${stamp}`, p256dh: "CHAVE-P256DH", auth: "CHAVE-AUTH" } });
  await db.auditLog.create({ data: { userId: u.id, actor: "USER", action: "TESTE", entityType: "User", ip: "203.0.113.9", userAgent: "agente-secreto" } });
  // dados de outra pessoa, que NUNCA podem aparecer
  const xacc = await db.financialAccount.create({ data: { userId: x.id, name: "Conta Outra", type: "CHECKING", openingBalance: "9.00", openingDate: new Date() } });
  await db.transaction.create({ data: { userId: x.id, accountId: xacc.id, type: "EXPENSE", description: "Compra da Outra Pessoa", amount: "7.00", date: new Date(), status: "PAID" } });
  await db.note.create({ data: { userId: x.id, type: "NOTE", title: "Nota da Outra", content: "dado alheio" } });

  const b = await buildBackup(u.id);
  const json = toJson(b);

  await t("traz o perfil e as contagens do próprio usuário", async () => {
    assert.equal(b.usuario?.email, `bk-${stamp}@teste.dev`);
    assert.equal(b.contagens.contas, 1);
    assert.equal(b.contagens.projetos, 1);
    assert.equal(b.contagens.notas, 1);
    assert.equal(b.contagens.notas_etiquetas, 1);
  });
  await t("inclui o lançamento apagado (marcado), para o backup ser fiel", async () => {
    const rows = b.dados.lancamentos as Array<{ id: string; description: string; deletedAt: unknown }>;
    assert.equal(rows.length, 2);
    assert.ok(rows.find((r) => r.id === gone.id)?.deletedAt);
  });
  await t("nada de outra pessoa entra no arquivo", async () => {
    for (const s of ["Conta Outra", "Compra da Outra Pessoa", "Nota da Outra", "dado alheio", `bkx-${stamp}`]) assert.ok(!json.includes(s), s);
  });
  await t("nenhum segredo entra: tokens, chaves de push, chave interna de arquivo, IP e agente", async () => {
    for (const s of ["TOKEN-CIFRADO", "CHAVE-P256DH", "CHAVE-AUTH", "segredo-interno.pdf", "203.0.113.9", "agente-secreto"]) assert.ok(!json.includes(s), s);
    assert.equal(await db.integration.count({ where: { userId: u.id } }), 1); assert.equal(await db.pushSubscription.count({ where: { userId: u.id } }), 1); assert.ok(!json.includes("ana@gmail.test") && !("integracoes" in b.dados) && !("push" in b.dados));
  });
  await t("valores em dinheiro e datas saem legíveis (texto), e o JSON é válido", async () => {
    const parsed = JSON.parse(json) as { dados: { lancamentos: Array<{ description: string; amount: unknown; date: string }> } };
    const l = parsed.dados.lancamentos.find((r) => r.description === "Mercado Ana");
    assert.equal(String(l?.amount), "42.5");
    assert.match(String(l?.date), /^\d{4}-\d{2}-\d{2}T/);
  });
  await t("avisa o que não vai no arquivo", async () => {
    assert.ok(b.naoIncluido.length >= 3 && b.naoIncluido.some((s) => s.includes("Arquivos enviados")));
  });
  await t("usuário sem dados recebe um backup vazio e válido", async () => {
    const e = await db.user.create({ data: { email: `bke-${stamp}@teste.dev` } });
    const eb = await buildBackup(e.id);
    assert.equal(Object.values(eb.contagens).reduce((a, n) => a + n, 0), 0);
    JSON.parse(toJson(eb));
  });

  console.log(`\n${ok} verificações passaram`);
  await db.$disconnect();
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); });
