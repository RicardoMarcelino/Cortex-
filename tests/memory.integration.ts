// Memória num banco de TESTE, com embeddings de teste (EMBEDDINGS_PROVIDER=fake, sem rede):
//   DATABASE_URL=... npx tsx --conditions=react-server tests/memory.integration.ts
import "dotenv/config";
import assert from "node:assert/strict";

process.env.EMBEDDINGS_PROVIDER = "fake";
delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.VERCEL;
let ok = 0;
async function t(n: string, f: () => Promise<void>) { await f(); ok++; console.log("  ✓", n); }

/** PDF mínimo válido com uma linha de texto. */
function tinyPdf(text: string) {
  const stream = `BT /F1 18 Tf 50 700 Td (${text}) Tj ET`;
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let pdf = "%PDF-1.4\n"; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = pdf.length; pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

async function main() {
  const { db } = await import("../src/server/db");
  const N = await import("../src/server/domain/memory/notes");
  const { searchMemory, relatedNotes } = await import("../src/server/domain/memory/search");
  const { assertPublicUrl } = await import("../src/server/domain/memory/link-meta");
  const { readFileBytes } = await import("../src/server/domain/memory/files");
  const u = await db.user.create({ data: { email: `mem-${Date.now()}@teste.dev` } });
  const x = await db.user.create({ data: { email: `memx-${Date.now()}@teste.dev` } });
  const base = { url: null, language: null, sourceRef: null, projectId: null, tags: [] as string[], isPinned: false, inInbox: false };

  await t("captura rápida entende o tipo, sugere etiquetas e guarda na caixa de entrada", async () => {
    const link = await N.capture(u.id, "https://www.youtube.com/watch?v=abc Aula sobre funil de vendas");
    assert.equal(link.type, "LINK"); assert.equal(link.inInbox, true);
    const code = await N.capture(u.id, "# leads por marca\nSELECT marca, count(*) FROM leads\nGROUP BY marca;");
    assert.equal(code.type, "SNIPPET"); assert.equal(code.language, "sql"); assert.equal(code.title, "leads por marca");
    const prompt = await N.capture(u.id, "Aja como vendedor experiente e responda à objeção {{objecao}} com empatia.");
    assert.equal(prompt.type, "PROMPT");
    const voice = await N.capture(u.id, "lembrar de ligar para o cliente do Dolphin amanhã", { voice: true });
    assert.equal(voice.type, "VOICE");
    const tags = (await db.noteTag.findMany({ where: { noteId: link.id }, include: { tag: true } })).map((t) => t.tag.name);
    assert.ok(tags.includes("vídeo") && tags.includes("vendas"), tags.join(","));
    assert.equal(await db.note.count({ where: { userId: u.id, inInbox: true } }), 4);
  });

  await t("organizar tira da caixa de entrada com o tipo e as etiquetas escolhidos", async () => {
    const n = await db.note.findFirstOrThrow({ where: { userId: u.id, type: "VOICE" } });
    await N.organize(u.id, n.id, "NOTE", ["follow-up", "#Clientes"]);
    const after = await db.note.findUniqueOrThrow({ where: { id: n.id }, include: { tags: { include: { tag: true } } } });
    assert.equal(after.inInbox, false); assert.equal(after.type, "NOTE");
    assert.deepEqual(after.tags.map((t) => t.tag.name).sort(), ["clientes", "follow-up"]);
  });

  let objId = "";
  await t("busca por texto: sem acento, por prefixo e por etiqueta", async () => {
    const o = await N.createNote(u.id, { ...base, type: "NOTE", title: "Resposta para objeção de preço", content: "Quando o cliente disser que está caro, mostrar custo por km e garantia da bateria.", tags: ["vendas", "objeções"] });
    objId = o.id;
    assert.equal((await searchMemory(u.id, "objecao preco")).hits[0]?.id, o.id, "sem acento");
    assert.ok((await searchMemory(u.id, "garant")).hits.some((h) => h.id === o.id), "prefixo");
    const byTag = await searchMemory(u.id, "#objeções");
    assert.deepEqual(byTag.hits.map((h) => h.id), [o.id]);
  });

  await t("busca por significado acha o que a busca por texto não acha, com o trecho citado", async () => {
    const r = await searchMemory(u.id, "cliente reclamou que achou caro o valor");
    assert.equal(r.semantic, true);
    const hit = r.hits.find((h) => h.id === objId)!;
    assert.ok(hit, "achou pela proximidade de significado");
    assert.ok(hit.via.includes("significado"));
    assert.ok(hit.passage.some((s) => s.hit), "trecho com as palavras marcadas");
  });

  await t("conexões: [[ligação]], quem cita e etiquetas em comum", async () => {
    const a = await N.createNote(u.id, { ...base, type: "SUMMARY", title: "Técnicas de fechamento", content: "Depois de tratar a [[Resposta para objeção de preço]], propor o test drive.", tags: ["vendas"] });
    const relA = await relatedNotes(u.id, a.id);
    assert.ok(relA.some((r) => r.id === objId && r.why === "citada nesta nota"));
    const relO = await relatedNotes(u.id, objId);
    assert.ok(relO.some((r) => r.id === a.id && r.why === "cita esta nota"));
    assert.ok(relO.some((r) => r.why.startsWith("etiquetas")), "nota de vídeo com #vendas em comum");
  });

  let pdfNote = "";
  await t("arquivo PDF: guarda, extrai o texto e entra na busca", async () => {
    const n = await N.uploadFile(u.id, { name: "manual-garantia.pdf", type: "application/pdf", bytes: tinyPdf("Garantia da bateria Blade de 8 anos") }, null);
    pdfNote = n.id;
    assert.equal(n.type, "DOCUMENT"); assert.match(n.content, /Blade/);
    assert.ok(n.fileKey && (await readFileBytes(n.fileKey))?.length);
    assert.ok((await searchMemory(u.id, "bateria blade")).hits.some((h) => h.id === n.id));
  });

  await t("arquivos recusados: tipo falso, grande demais e vazio", async () => {
    await assert.rejects(N.uploadFile(u.id, { name: "virus.pdf", type: "application/pdf", bytes: new TextEncoder().encode("MZ\u0090\u0000 não é pdf") }, null), /Tipo de arquivo não aceito/);
    await assert.rejects(N.uploadFile(u.id, { name: "g.txt", type: "text/plain", bytes: new Uint8Array(10 * 1024 * 1024 + 1).fill(65) }, null), /10 MB/);
    await assert.rejects(N.uploadFile(u.id, { name: "v.txt", type: "text/plain", bytes: new Uint8Array(0) }, null), /vazio/);
  });

  await t("isolamento: outro usuário não acha, não edita e não apaga", async () => {
    assert.equal((await searchMemory(x.id, "objecao preco")).hits.length, 0);
    await assert.rejects(N.updateNote(x.id, objId, { ...base, type: "NOTE", title: "hack", content: "" }), /não encontrada/);
    await assert.rejects(N.trashNote(x.id, objId), /não encontrada/);
  });

  await t("notas criadas sem chave de IA ficam pendentes e são preparadas depois", async () => {
    delete process.env.EMBEDDINGS_PROVIDER;
    const n = await N.createNote(u.id, { ...base, type: "IDEA", title: "App de revisão por km", content: "Lembrete de revisão do carro pela quilometragem." });
    assert.equal((await db.note.findUniqueOrThrow({ where: { id: n.id } })).embeddingStatus, "PENDING");
    assert.ok((await db.noteChunk.count({ where: { noteId: n.id } })) >= 1, "trechos prontos para a busca por texto");
    assert.equal((await searchMemory(u.id, "revisao km")).semantic, false);
    process.env.EMBEDDINGS_PROVIDER = "fake";
    const r = await N.indexPending(u.id);
    assert.ok(r.ok >= 1); assert.equal((await db.note.findUniqueOrThrow({ where: { id: n.id } })).embeddingStatus, "READY");
  });

  await t("lixeira: some da busca, trechos e arquivo apagados", async () => {
    const before = await db.note.findUniqueOrThrow({ where: { id: pdfNote } });
    await N.trashNote(u.id, pdfNote);
    assert.ok(!(await searchMemory(u.id, "bateria blade")).hits.some((h) => h.id === pdfNote));
    assert.equal(await db.noteChunk.count({ where: { noteId: pdfNote } }), 0);
    assert.equal(await readFileBytes(before.fileKey!), null);
    assert.ok(await db.auditLog.count({ where: { userId: u.id, entityType: "Note" } }) >= 8);
  });

  await t("leitura de links não acessa a rede interna", async () => {
    for (const bad of ["http://127.0.0.1/admin", "http://169.254.169.254/latest/meta-data", "http://10.0.0.5", "file:///etc/passwd", "http://user:pw@example.com", "http://[::1]/"]) await assert.rejects(assertPublicUrl(bad), Error, bad);
  });

  console.log(`\n${ok} verificações aprovadas.`);
}
main().catch((e) => { console.error("FALHOU:", e); process.exit(1); }).finally(async () => { const { db } = await import("../src/server/db"); await db.$disconnect(); });
