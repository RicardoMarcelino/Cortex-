import { describe, expect, it } from "vitest";
import { slugify, uniqueSlug } from "@/lib/projects/slug";
import { healthSignals, progress } from "@/lib/projects/health";

describe("endereço do projeto", () => {
  it("tira acentos e símbolos", () => {
    expect(slugify("Novas Empresas & Ideias")).toBe("novas-empresas-ideias");
    expect(slugify("  Projeto Sexta-Feira 3.0 ")).toBe("projeto-sexta-feira-3-0");
    expect(slugify("!!!")).toBe("projeto");
  });
  it("não repete endereço", () => {
    expect(uniqueSlug("nutridiet", new Set(["nutridiet", "nutridiet-2"]))).toBe("nutridiet-3");
    expect(uniqueSlug("radar", new Set())).toBe("radar");
  });
});

describe("saúde do projeto", () => {
  const base = { status: "IN_PROGRESS", dueDate: null, lastActivity: "2026-11-29", today: "2026-12-01", approvedBudget: 0, spent: 0 };
  it("progresso ignora canceladas", () => {
    expect(progress([{ status: "DONE", dueDate: null }, { status: "TODO", dueDate: null }, { status: "CANCELED", dueDate: null }])).toEqual({ total: 2, done: 1, pct: 50 });
  });
  it("atrasos e bloqueios deixam em risco", () => {
    const h = healthSignals({ ...base, dueDate: "2026-11-20", tasks: [{ status: "TODO", dueDate: "2026-11-28" }, { status: "BLOCKED", dueDate: null }] });
    expect(h.level).toBe("risk");
    expect(h.signals.map((s) => s.code)).toEqual(["late", "late_tasks", "blocked"]);
  });
  it("prazo apertado com pouco feito e projeto parado", () => {
    const h = healthSignals({ ...base, dueDate: "2026-12-10", lastActivity: "2026-11-10", tasks: [{ status: "TODO", dueDate: null }, { status: "TODO", dueDate: null }, { status: "DONE", dueDate: null }] });
    expect(h.signals.map((s) => s.code)).toEqual(["tight", "stalled"]);
    expect(h.level).toBe("attention");
  });
  it("orçamento: 80% avisa, acima de 100% é risco", () => {
    expect(healthSignals({ ...base, tasks: [{ status: "TODO", dueDate: null }], approvedBudget: 1000, spent: 850 }).signals[0].code).toBe("budget_80");
    const over = healthSignals({ ...base, tasks: [{ status: "TODO", dueDate: null }], approvedBudget: 1000, spent: 1250 });
    expect(over.level).toBe("risk"); expect(over.signals[0].text).toContain("25%");
  });
  it("ideia e concluído não geram alertas", () => {
    expect(healthSignals({ ...base, status: "IDEA", dueDate: "2020-01-01", tasks: [] }).level).toBe("idle");
    expect(healthSignals({ ...base, status: "COMPLETED", dueDate: "2020-01-01", tasks: [] }).signals).toEqual([]);
  });
});
