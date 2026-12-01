import { describe, expect, it } from "vitest";
import { isQuiet, localHHMM, mondayOf, weekday, whenText, HHMM } from "@/lib/notifications/meta";

describe("silêncio noturno e horários", () => {
  it("janela que passa da meia-noite", () => {
    expect(isQuiet("23:10", "22:00", "07:00")).toBe(true);
    expect(isQuiet("06:59", "22:00", "07:00")).toBe(true);
    expect(isQuiet("07:00", "22:00", "07:00")).toBe(false);
    expect(isQuiet("12:00", "22:00", "07:00")).toBe(false);
  });
  it("janela no mesmo dia e sem silêncio", () => {
    expect(isQuiet("13:30", "13:00", "14:00")).toBe(true);
    expect(isQuiet("14:00", "13:00", "14:00")).toBe(false);
    expect(isQuiet("03:00", null, null)).toBe(false);
  });
  it("hora local no fuso do usuário", () => {
    expect(localHHMM(new Date("2026-12-01T13:30:00Z"), "America/Sao_Paulo")).toBe("10:30");
    expect(localHHMM(new Date("2026-12-01T03:05:00Z"), "America/Sao_Paulo")).toBe("00:05");
    expect(HHMM.test("07:00")).toBe(true); expect(HHMM.test("24:00")).toBe(false);
  });
  it("semana começa na segunda", () => {
    expect(mondayOf("2026-12-01")).toBe("2026-11-30");
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
    expect(weekday("2026-12-07")).toBe(1);
  });
  it("texto do vencimento", () => {
    expect(whenText(0)).toBe("vence hoje"); expect(whenText(1)).toBe("vence amanhã"); expect(whenText(3)).toBe("vence em 3 dias");
    expect(whenText(-1)).toBe("venceu ontem"); expect(whenText(-4)).toBe("venceu há 4 dias");
  });
});
