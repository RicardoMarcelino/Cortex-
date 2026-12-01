import { afterEach, describe, expect, it } from "vitest";
import { generateText, tool } from "ai";
import { z } from "zod";
import { bestMatch, clean, splitLocal } from "@/lib/assistant/match";
import { speakable } from "@/lib/cortex-voice";
import { chatModelInfo } from "@/server/ai/models";
import { fakeChatModel } from "@/server/ai/fake-model";

const items = [{ id: "1", name: "Nubank Roxinho" }, { id: "2", name: "Itaú corrente" }, { id: "3", name: "Itaú poupança" }];

describe("nomes ditos pela IA viram registros certos", () => {
  it("acha pelo começo, sem acento e por palavra", () => {
    expect(bestMatch("nubank", items)?.id).toBe("1");
    expect(bestMatch("itau corrente", items)?.id).toBe("2");
    expect(bestMatch("poupança", items)?.id).toBe("3");
  });
  it("na dúvida não chuta", () => {
    expect(bestMatch("itaú", items)).toBeNull();
    expect(bestMatch("bradesco", items)).toBeNull();
    expect(bestMatch("", items)).toBeNull();
  });
  it("data e hora locais", () => {
    expect(splitLocal("2026-12-02T10:30")).toEqual({ date: "2026-12-02", time: "10:30" });
    expect(splitLocal("2026-12-02")).toEqual({ date: "2026-12-02", time: null });
    expect(splitLocal("amanhã")).toBeNull();
    expect(clean("  a\n b  ", 3)).toBe("a b");
  });
});

describe("voz", () => {
  it("fala sem as marcas de fonte, links e símbolos", () => {
    expect(speakable("Pela sua memória: mostrar o custo por km [1]. Veja https://x.dev **já**")).toBe("Pela sua memória: mostrar o custo por km . Veja já");
  });
});

describe("qual IA responde", () => {
  const keep = { ...process.env };
  afterEach(() => { process.env = { ...keep }; });
  it("sem chave: IA desligada", () => {
    delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY; delete process.env.CORTEX_AI_PROVIDER; delete process.env.CORTEX_CHAT_MODEL;
    expect(chatModelInfo()).toBeNull();
  });
  it("usa a escolha do .env e cai para a chave que existir", () => {
    delete process.env.CORTEX_AI_PROVIDER;
    process.env.ANTHROPIC_API_KEY = "x"; delete process.env.OPENAI_API_KEY; process.env.CORTEX_CHAT_MODEL = "openai:gpt-5.5";
    expect(chatModelInfo()).toEqual({ provider: "anthropic", model: "claude-sonnet-5-5" });
    process.env.OPENAI_API_KEY = "y";
    expect(chatModelInfo()).toEqual({ provider: "openai", model: "gpt-5.5" });
    process.env.CORTEX_CHAT_MODEL = "anthropic:claude-opus-5-5";
    expect(chatModelInfo()).toEqual({ provider: "anthropic", model: "claude-opus-5-5" });
  });
});

describe("modelo de roteiro (testes)", () => {
  const calls: unknown[] = [];
  const tools = {
    propor_lancamento: tool({ inputSchema: z.object({ tipo: z.string(), descricao: z.string(), valor: z.number(), data: z.string(), parcelas: z.number() }), execute: async (i) => { calls.push(i); return { actionId: "a1", status: "aguardando" }; } }),
    propor_evento: tool({ inputSchema: z.object({ titulo: z.string(), inicio: z.string(), duracaoMinutos: z.number() }), execute: async (i) => { calls.push(i); return { actionId: "a2" }; } }),
  };
  it("lançamento com valor, data e parcelas da frase", async () => {
    await generateText({ model: fakeChatModel(), system: "Hoje é 2026-12-01.", prompt: "comprei um pneu de 1.200 em 3x ontem", tools });
    expect(calls.at(-1)).toMatchObject({ tipo: "despesa", valor: 1200, data: "2026-11-30", parcelas: 3 });
  });
  it("evento amanhã às 10", async () => {
    await generateText({ model: fakeChatModel(), system: "Hoje é 2026-12-01.", prompt: "Marca reunião com o cliente amanhã às 10", tools });
    expect(calls.at(-1)).toMatchObject({ titulo: "Reunião com o cliente", inicio: "2026-12-02T10:00" });
  });
});
