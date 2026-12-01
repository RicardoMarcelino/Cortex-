import { describe, expect, it } from "vitest";
import { detectCapture, detectLanguage } from "@/lib/memory/detect";
import { suggestTags, normalizeTag } from "@/lib/memory/tags";
import { chunkText, cosine, excerpt, fuseRanks, terms, wikiLinks } from "@/lib/memory/text";

describe("captura rápida", () => {
  it("link com comentário", () => {
    const d = detectCapture("https://www.youtube.com/watch?v=abc Aula de funil de vendas");
    expect(d).toMatchObject({ type: "LINK", url: "https://www.youtube.com/watch?v=abc", title: "Aula de funil de vendas" });
  });
  it("link sozinho usa o site como título", () => {
    expect(detectCapture("https://github.com/vercel/next.js").title).toBe("github.com");
  });
  it("código python com comentário vira título", () => {
    const d = detectCapture("# baixar arquivos\nimport requests\nr = requests.get(url)\nprint(r.status_code)");
    expect(d).toMatchObject({ type: "SNIPPET", language: "python", title: "baixar arquivos" });
  });
  it("bloco ``` com linguagem", () => {
    const d = detectCapture("```bash\nnpm run build\nnpx prisma migrate deploy\n```");
    expect(d.type).toBe("SNIPPET"); expect(d.language).toBe("bash"); expect(d.content).toBe("npm run build\nnpx prisma migrate deploy");
  });
  it("prompt por variável ou por prefixo", () => {
    expect(detectCapture("Aja como um vendedor da BYD e responda a objeção {{objecao}} do cliente.").type).toBe("PROMPT");
    expect(detectCapture("prompt: revise este código e aponte bugs").type).toBe("PROMPT");
  });
  it("glossário: termo e definição", () => {
    const d = detectCapture("CAC: custo de aquisição de cliente");
    expect(d).toMatchObject({ type: "GLOSSARY", title: "CAC" });
  });
  it("ideia curta e nota longa", () => {
    expect(detectCapture("App que lembra revisão do carro pelo km").type).toBe("IDEA");
    expect(detectCapture("Reunião com a equipe.\nPontos: metas de dezembro, escala de folgas e test drives no sábado.").type).toBe("NOTE");
    expect(detectCapture("ideia: marketplace de peças").title).toBe("marketplace de peças");
  });
  it("linguagens comuns", () => {
    expect(detectLanguage("SELECT * FROM leads WHERE marca = 'BYD';")).toBe("sql");
    expect(detectLanguage("const x = () => console.log(1)")).toBe("javascript");
  });
});

describe("etiquetas automáticas", () => {
  it("hashtag, site, linguagem e assunto", () => {
    const t = suggestTags("Script de follow-up para cliente que sumiu #whatsapp", "https://youtube.com/x", null);
    expect(t).toEqual(expect.arrayContaining(["whatsapp", "vídeo", "vendas"]));
    expect(suggestTags("import os", null, "python")).toContain("python");
    expect(normalizeTag("#Tráfego Pago ")).toBe("tráfego-pago");
  });
});

describe("texto para busca", () => {
  it("trechos com sobreposição, sem perder texto", () => {
    const p = Array.from({ length: 30 }, (_, i) => `Frase número ${i} sobre vendas e follow-up com clientes.`).join(" ");
    const c = chunkText(p, 300, 60);
    expect(c.length).toBeGreaterThan(3); expect(c.every((x) => x.length <= 360)).toBe(true);
    expect(c.join(" ")).toContain("Frase número 29");
  });
  it("[[ligações]] entre notas", () => { expect(wikiLinks("ver [[Funil de vendas]] e [[CAC]] e [[CAC]]")).toEqual(["Funil de vendas", "CAC"]); });
  it("palavras sem acento e sem as pequenas", () => { expect(terms("A objeção do Cliente é preço")).toEqual(["objecao", "cliente", "preco"]); });
  it("trecho destacado em volta da palavra", () => {
    const s = excerpt("Muito texto antes. O cliente disse que o preço está alto e pediu desconto.", "preço");
    expect(s.filter((x) => x.hit).map((x) => x.t)).toEqual(["preço"]);
  });
  it("fusão de rankings favorece quem aparece nas duas listas", () => {
    const s = fuseRanks([["a", "b", "c"], ["c", "a"]]);
    expect([...s.entries()].sort((x, y) => y[1] - x[1])[0][0]).toBe("a");
    expect(cosine([1, 0], [1, 0])).toBe(1); expect(cosine([1, 0], [0, 1])).toBe(0);
  });
});
