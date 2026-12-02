import { describe, expect, it } from "vitest";
import { parseThemeCommand, themeReply } from "../../src/lib/theme-command";

describe("comando de tema por voz ou texto", () => {
  it.each([
    ["Cortex por favor modo claro", "light"],
    ["cortex, por favor, ative o modo claro", "light"],
    ["Modo escuro", "dark"],
    ["muda para o tema escuro por favor", "dark"],
    ["Cortex, coloca no modo noturno", "dark"],
    ["modo do sistema", "system"],
    ["Cortex deixa o tema automático", "system"],
    ["acende a luz", "light"],
    ["Cortex apaga a luz", "dark"],
    ["liga a lâmpada", "light"],
    ["desliga a lâmpada", "dark"],
    ["bom dia Cortex modo escuro", "dark"],
    ["modo dia", "light"],
    ["boa noite, modo claro", "light"],
  ] as const)("%s → %s", (frase, esperado) => { expect(parseThemeCommand(frase)).toBe(esperado); });

  it.each([
    "quanto tenho de saldo?", "bom dia", "o tema do meu projeto é escuro", "acende a luz da sala", "apaga a luz do quarto",
    "o texto ficou claro?", "modo", "tema", "escuro", "qual é o modo de pagamento mais barato", "marca reunião amanhã às 9",
    "Gastei 45 de almoço hoje", "", "modo claro ".repeat(10),
  ])("não confunde: %s", (frase) => { expect(parseThemeCommand(frase)).toBeNull(); });

  it("a resposta diz o que realmente ficou", () => {
    expect(themeReply("light", "light")).toBe("Pronto, modo claro ativado.");
    expect(themeReply("dark", "dark")).toBe("Pronto, modo escuro ativado.");
    expect(themeReply("system", "dark")).toContain("escuro");
    expect(themeReply("system", "light")).toContain("claro");
  });
});
