import { describe, expect, it } from "vitest";
import { buildAlerts, buildSummary, sortTasks, type DashboardData } from "../../src/lib/dashboard-rules";
import { addMonths, diffDays, startOfDayIn, todayIn, tzOffsetMinutes } from "../../src/lib/tz";

const base = (o: Partial<DashboardData> = {}): DashboardData => ({
  firstName: "Ricardo", timezone: "America/Sao_Paulo", today: "2026-11-30",
  balance: { total: 1000, accounts: 1 }, month: { income: 0, expense: 0, pendingIncome: 0, pendingExpense: 0 },
  previousMonthExpense: 0, due: [], events: [], tasks: [], projects: [], hasDemo: false, ...o,
});

describe("fuso horário", () => {
  it("usa o dia de São Paulo, não o UTC", () => {
    expect(todayIn("America/Sao_Paulo", new Date("2026-12-01T02:30:00Z"))).toBe("2026-11-30");
  });
  it("calcula o início do dia no fuso", () => {
    expect(tzOffsetMinutes("America/Sao_Paulo", new Date("2026-11-30T12:00:00Z"))).toBe(-180);
    expect(startOfDayIn("2026-11-30", "America/Sao_Paulo").toISOString()).toBe("2026-11-30T03:00:00.000Z");
    expect(startOfDayIn("2026-11-30", "America/Manaus").toISOString()).toBe("2026-11-30T04:00:00.000Z");
  });
  it("datas de calendário", () => {
    expect(addMonths("2026-11-30", 1)).toBe("2026-12-01");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-01");
    expect(diffDays("2026-11-28", "2026-12-05")).toBe(7);
  });
});

describe("alertas", () => {
  it("sem dados não há alertas", () => {
    expect(buildAlerts(base())).toEqual([]);
  });
  it("conta vencida, contas acima do saldo e conta de hoje, nessa ordem", () => {
    const a = buildAlerts(base({
      balance: { total: 100, accounts: 1 },
      due: [
        { id: "1", kind: "bill", title: "Luz", amount: 80, dueDate: "2026-11-27", isDemo: false },
        { id: "2", kind: "bill", title: "Internet", amount: 120, dueDate: "2026-11-30", isDemo: false },
      ],
    }));
    expect(a.map((x) => x.title)).toEqual(["1 conta vencida", "Contas acima do saldo", "1 conta vence hoje"]);
    expect(a[0].detail).toContain("há 3 dias");
  });
  it("saldo negativo só se houver conta cadastrada", () => {
    expect(buildAlerts(base({ balance: { total: -50, accounts: 1 } })).some((x) => x.title === "Saldo negativo")).toBe(true);
    expect(buildAlerts(base({ balance: { total: 0, accounts: 0 } })).length).toBe(0);
  });
  it("despesas 20% acima do mês anterior", () => {
    const a = buildAlerts(base({ previousMonthExpense: 1000, month: { income: 5000, expense: 1300, pendingIncome: 0, pendingExpense: 0 } }));
    expect(a.map((x) => x.title)).toContain("Despesas 30% acima do mês passado");
  });
  it("prazos de projeto", () => {
    const p = { id: "p", slug: "p", name: "NutriDiet", color: "#000", status: "IN_PROGRESS", total: 4, done: 1, nextMilestone: null };
    expect(buildAlerts(base({ projects: [{ ...p, dueDate: "2026-11-25" }] }))[0].title).toBe("Prazo do projeto NutriDiet vencido");
    expect(buildAlerts(base({ projects: [{ ...p, dueDate: "2026-12-03" }] }))[0].title).toBe("Prazo do projeto NutriDiet em 3 dias");
  });
});

describe("tarefas e resumo", () => {
  it("ordena atrasadas, prioridade e prazo", () => {
    const t = sortTasks([
      { id: "1", title: "baixa", priority: "LOW", status: "TODO", dueDate: null, project: null, isDemo: false },
      { id: "2", title: "urgente", priority: "URGENT", status: "TODO", dueDate: "2026-12-10", project: null, isDemo: false },
      { id: "3", title: "atrasada", priority: "MEDIUM", status: "TODO", dueDate: "2026-11-01", project: null, isDemo: false },
      { id: "4", title: "alta cedo", priority: "HIGH", status: "TODO", dueDate: "2026-12-01", project: null, isDemo: false },
    ], "2026-11-30");
    expect(t.map((x) => x.title)).toEqual(["atrasada", "urgente", "alta cedo", "baixa"]);
  });
  it("resumo vazio orienta sem inventar números", () => {
    const s = buildSummary(base({ balance: { total: 0, accounts: 0 } }));
    expect(s).toHaveLength(1);
    expect(s[0]).toContain("dados de demonstração");
  });
  it("resumo com pendências reais", () => {
    const nb = (xs: string[]) => xs.map((x) => x.replace(/\u00a0/g, " "));
    const s = buildSummary(base({
      month: { income: 5000, expense: 3200, pendingIncome: 0, pendingExpense: 0 },
      due: [{ id: "1", kind: "bill", title: "Internet", amount: 120, dueDate: "2026-11-30", isDemo: false }],
      events: [{ id: "e", title: "Reunião", startAt: "", day: "2026-11-30", allDay: false, location: null, priority: "HIGH", context: "PROFESSIONAL", isDemo: false }],
    }));
    expect(nb(s)).toEqual([
      'Hoje você tem 1 compromisso, começando por "Reunião".',
      "1 conta vence hoje, somando R$ 120,00.",
      "No mês, as receitas superam as despesas em R$ 1.800,00.",
    ]);
  });
});
