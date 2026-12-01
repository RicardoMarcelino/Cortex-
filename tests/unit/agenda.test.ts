import { describe, expect, it } from "vitest";
import { buildRRule, describeRRule, expandEvent, parseRRule } from "../../src/lib/agenda/rrule";
import { instantToLocal, localToInstant, weekStart } from "../../src/lib/agenda/time";
import { fromGoogle, syncDecision, toGoogle } from "../../src/lib/agenda/google-map";
import { findOverlaps, layoutColumns } from "../../src/lib/agenda/overlap";

const TZ = "America/Sao_Paulo";
const at = (d: string, t: string) => localToInstant(d, t, TZ);
const days = (occ: { start: Date }[]) => occ.map((o) => instantToLocal(o.start, TZ).date + " " + instantToLocal(o.start, TZ).time);

describe("horário no fuso", () => {
  it("converte hora de parede de São Paulo para UTC e volta", () => {
    expect(at("2026-12-01", "09:30").toISOString()).toBe("2026-12-01T12:30:00.000Z");
    expect(instantToLocal(new Date("2026-12-02T02:15:00Z"), TZ)).toMatchObject({ date: "2026-12-01", time: "23:15" });
  });
  it("semana começa na segunda", () => { expect(weekStart("2026-12-06")).toBe("2026-11-30"); expect(weekStart("2026-11-30")).toBe("2026-11-30"); });
});

describe("repetição (RRULE)", () => {
  it("lê e escreve a regra", () => {
    const r = parseRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=6")!;
    expect(r).toEqual({ freq: "WEEKLY", interval: 2, byDay: [1, 3], count: 6, until: null });
    expect(buildRRule(r)).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=6");
    expect(describeRRule("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR")).toBe("Toda semana, dias úteis");
    expect(parseRRule("FREQ=HOURLY")).toBeNull();
  });
  it("semanal em dias úteis mantém o horário de parede", () => {
    const occ = expandEvent({ startAt: at("2026-11-30", "09:00"), endAt: at("2026-11-30", "09:30"), allDay: false, rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", exDates: [], timezone: TZ }, at("2026-11-30", "00:00"), at("2026-12-08", "00:00"));
    expect(days(occ)).toEqual(["2026-11-30 09:00", "2026-12-01 09:00", "2026-12-02 09:00", "2026-12-03 09:00", "2026-12-04 09:00", "2026-12-07 09:00"]);
    expect(occ[0].end.getTime() - occ[0].start.getTime()).toBe(30 * 60_000);
  });
  it("COUNT conta antes da exceção; EXDATE remove a ocorrência", () => {
    const occ = expandEvent({ startAt: at("2026-12-01", "08:00"), endAt: null, allDay: false, rrule: "FREQ=DAILY;COUNT=3", exDates: [at("2026-12-02", "08:00")], timezone: TZ }, at("2026-11-01", "00:00"), at("2027-01-01", "00:00"));
    expect(days(occ)).toEqual(["2026-12-01 08:00", "2026-12-03 08:00"]);
  });
  it("mensal no dia 31 pula meses sem esse dia; UNTIL é inclusivo", () => {
    const occ = expandEvent({ startAt: at("2026-12-31", "10:00"), endAt: null, allDay: false, rrule: "FREQ=MONTHLY;UNTIL=20270531T235959Z", exDates: [], timezone: TZ }, at("2026-12-01", "00:00"), at("2027-12-01", "00:00"));
    expect(days(occ)).toEqual(["2026-12-31 10:00", "2027-01-31 10:00", "2027-03-31 10:00", "2027-05-31 10:00"]);
  });
  it("anual (aniversário) e janela no meio da série", () => {
    const occ = expandEvent({ startAt: at("2020-03-15", "00:00"), endAt: null, allDay: true, rrule: "FREQ=YEARLY", exDates: [], timezone: TZ }, at("2027-01-01", "00:00"), at("2028-01-01", "00:00"));
    expect(days(occ)).toEqual(["2027-03-15 00:00"]);
  });
  it("evento único fora da janela não aparece; evento de vários dias que começou antes aparece", () => {
    const base = { allDay: false, rrule: null, exDates: [], timezone: TZ };
    expect(expandEvent({ ...base, startAt: at("2026-12-10", "10:00"), endAt: at("2026-12-10", "11:00") }, at("2026-12-01", "00:00"), at("2026-12-08", "00:00"))).toHaveLength(0);
    expect(expandEvent({ ...base, startAt: at("2026-11-29", "10:00"), endAt: at("2026-12-02", "10:00") }, at("2026-12-01", "00:00"), at("2026-12-08", "00:00"))).toHaveLength(1);
  });
});

describe("Google Calendar", () => {
  const ev = { id: "c1", title: "Reunião", description: null, location: "Loja", startAt: at("2026-12-01", "09:00"), endAt: at("2026-12-01", "10:00"), allDay: false, timezone: TZ, rrule: "FREQ=WEEKLY;BYDAY=TU", exDates: [at("2026-12-08", "09:00")], reminderMinutes: [30, 10] };
  it("envia horário, repetição, exceção e lembretes", () => {
    const g = toGoogle(ev);
    expect(g.start).toEqual({ dateTime: "2026-12-01T12:00:00.000Z", timeZone: TZ });
    expect(g.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=TU", "EXDATE:20261208T120000Z"]);
    expect(g.reminders?.overrides).toEqual([{ method: "popup", minutes: 30 }, { method: "popup", minutes: 10 }]);
    expect(g.extendedProperties?.private?.cortexId).toBe("c1");
  });
  it("dia inteiro usa data com fim exclusivo, nos dois sentidos", () => {
    const g = toGoogle({ ...ev, allDay: true, rrule: null, exDates: [], startAt: at("2026-12-25", "00:00"), endAt: at("2026-12-26", "00:00") });
    expect(g.start).toEqual({ date: "2026-12-25" }); expect(g.end).toEqual({ date: "2026-12-26" });
    const back = fromGoogle({ ...g, id: "x", etag: "\"1\"" }, TZ)!;
    expect(back.allDay).toBe(true); expect(instantToLocal(back.startAt, TZ).date).toBe("2026-12-25"); expect(back.endAt.getTime() - back.startAt.getTime()).toBe(86_400_000);
  });
  it("lê cancelamento de ocorrência de série", () => {
    const r = fromGoogle({ id: "m_20261215", status: "cancelled", recurringEventId: "m", originalStartTime: { dateTime: "2026-12-15T12:00:00Z" } }, TZ)!;
    expect(r.cancelled).toBe(true); expect(r.recurringEventId).toBe("m"); expect(r.originalStart?.toISOString()).toBe("2026-12-15T12:00:00.000Z");
  });
  it("decide envio, recebimento ou nada", () => {
    const t1 = new Date("2026-12-01T10:00:00Z"); const t2 = new Date("2026-12-01T11:00:00Z");
    expect(syncDecision({ syncStatus: "SYNCED", googleEtag: "a", updatedAt: t1 }, { etag: "a", updated: t1 })).toBe("skip");
    expect(syncDecision({ syncStatus: "PENDING_PUSH", googleEtag: "a", updatedAt: t2 }, { etag: "a", updated: t1 })).toBe("push");
    expect(syncDecision({ syncStatus: "SYNCED", googleEtag: "a", updatedAt: t2 }, { etag: "b", updated: t1 })).toBe("pull");
    expect(syncDecision({ syncStatus: "PENDING_PUSH", googleEtag: "a", updatedAt: t2 }, { etag: "b", updated: t1 })).toBe("push");
    expect(syncDecision({ syncStatus: "PENDING_PUSH", googleEtag: "a", updatedAt: t1 }, { etag: "b", updated: t2 })).toBe("pull");
  });
});

describe("sobreposição", () => {
  const it3 = (id: string, a: string, b: string) => ({ id, start: at("2026-12-01", a), end: at("2026-12-01", b), allDay: false });
  it("acha conflitos e monta colunas", () => {
    const items = [it3("a", "09:00", "10:00"), it3("b", "09:30", "10:30"), it3("c", "10:30", "11:00")];
    expect(findOverlaps(items).map(([x, y]) => x.id + y.id)).toEqual(["ab"]);
    const cols = layoutColumns(items);
    expect(cols.map((c) => `${c.col}/${c.cols}`)).toEqual(["0/2", "1/2", "0/1"]);
  });
});
