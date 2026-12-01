import { describe, expect, it } from "vitest";
import { parseMoney } from "../../src/lib/finance/money";
import { splitInstallments } from "../../src/lib/finance/installments";
import { invoiceFor, invoiceStatus } from "../../src/lib/finance/invoice-cycle";
import { addMonthsKeepDay } from "../../src/lib/finance/dates";
import { parseCsv, parseOfx, parseDate, decodeStatement, rowFingerprint } from "../../src/lib/finance/statement";
import { parseQuickEntry } from "../../src/lib/finance/quick-entry";
import { suggestCategory } from "../../src/lib/finance/categorize";
import { merchantKey } from "../../src/lib/finance/text";
import { categoryVariation, detectRecurring, projectCashFlow } from "../../src/lib/finance/analytics";

describe("dinheiro e datas", () => {
  it("lê valores brasileiros", () => {
    expect(parseMoney("1.234,56")).toBe(1234.56);
    expect(parseMoney("R$ 150")).toBe(150);
    expect(parseMoney("2.500")).toBe(2500);
    expect(parseMoney("-89,90")).toBe(-89.9);
    expect(parseMoney("10,999")).toBeNaN();
    expect(parseMoney("")).toBeNaN();
  });
  it("mesmo dia no mês seguinte, ajustando fim de mês", () => {
    expect(addMonthsKeepDay("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsKeepDay("2026-11-30", 3)).toBe("2027-02-28");
    expect(addMonthsKeepDay("2026-10-15", 2)).toBe("2026-12-15");
  });
  it("datas de extrato", () => {
    expect(parseDate("30/11/2026")).toBe("2026-11-30");
    expect(parseDate("2026-11-30")).toBe("2026-11-30");
    expect(parseDate("20261130120000[-3:BRT]")).toBe("2026-11-30");
    expect(parseDate("31/02/2026")).toBeNull();
  });
});

describe("parcelas", () => {
  it("soma exata, centavos na 1ª", () => {
    const p = splitInstallments(1000, 3, "2026-11-30");
    expect(p.map((x) => x.amount)).toEqual([333.34, 333.33, 333.33]);
    expect(p.map((x) => x.date)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30"]);
    expect(() => splitInstallments(100, 0, "2026-01-01")).toThrow();
    expect(() => splitInstallments(100, 73, "2026-01-01")).toThrow();
  });
});

describe("fatura do cartão", () => {
  it("compra antes/depois do fechamento", () => {
    // fecha dia 5, vence dia 12
    expect(invoiceFor("2026-11-05", 5, 12)).toEqual({ referenceMonth: "2026-11-01", closingDate: "2026-11-05", dueDate: "2026-11-12" });
    expect(invoiceFor("2026-11-06", 5, 12)).toEqual({ referenceMonth: "2026-12-01", closingDate: "2026-12-05", dueDate: "2026-12-12" });
  });
  it("vencimento no mês seguinte quando vence antes do fechamento", () => {
    // fecha dia 28, vence dia 5
    expect(invoiceFor("2026-11-20", 28, 5)).toEqual({ referenceMonth: "2026-11-01", closingDate: "2026-11-28", dueDate: "2026-12-05" });
  });
  it("fechamento dia 31 em fevereiro", () => {
    expect(invoiceFor("2027-02-20", 31, 10).closingDate).toBe("2027-02-28");
  });
  it("situação", () => {
    expect(invoiceStatus("2026-11-03", "2026-11-05", "2026-11-12", 500, 0)).toBe("OPEN");
    expect(invoiceStatus("2026-11-07", "2026-11-05", "2026-11-12", 500, 0)).toBe("CLOSED");
    expect(invoiceStatus("2026-11-13", "2026-11-05", "2026-11-12", 500, 0)).toBe("OVERDUE");
    expect(invoiceStatus("2026-11-13", "2026-11-05", "2026-11-12", 500, 500)).toBe("PAID");
  });
});

describe("extratos", () => {
  it("CSV Nubank conta (vírgula, valor com sinal)", () => {
    const r = parseCsv("Data,Valor,Identificador,Descrição\n30/11/2026,-150.00,abc,Posto Shell\n29/11/2026,2300.00,def,Transferência recebida - Comissão");
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.date, x.amount])).toEqual([["2026-11-30", -150], ["2026-11-29", 2300]]);
  });
  it("CSV com ponto e vírgula, débito e crédito separados", () => {
    const r = parseCsv('Data;Histórico;Débito;Crédito\n01/11/2026;"Aluguel; novembro";2.100,00;\n05/11/2026;Salário;;6.500,00');
    expect(r.rows.map((x) => [x.description, x.amount])).toEqual([["Aluguel; novembro", -2100], ["Salário", 6500]]);
  });
  it("CSV com linha ruim reporta o erro e segue", () => {
    const r = parseCsv("data,descricao,valor\n99/99/2026,X,10\n01/11/2026,Mercado,-50,00");
    expect(r.errors[0].line).toBe(2);
    expect(r.rows).toHaveLength(0 + (r.rows.length));
  });
  it("CSV sem colunas reconhecidas", () => {
    expect(parseCsv("a,b,c\n1,2,3").errors[0].message).toContain("Não reconheci as colunas");
  });
  it("OFX com FITID", () => {
    const ofx = "OFXHEADER:100\n<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261128000000[-3:BRT]<TRNAMT>-89.90<FITID>2026112801<MEMO>COMPRA MERCADO</STMTTRN><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>6500.00<FITID>X2<NAME>SALARIO</STMTTRN></BANKTRANLIST></OFX>";
    const r = parseOfx(ofx);
    expect(r.rows).toEqual([
      { date: "2026-11-28", description: "COMPRA MERCADO", amount: -89.9, externalId: "2026112801", line: 1 },
      { date: "2026-11-05", description: "SALARIO", amount: 6500, externalId: "X2", line: 2 },
    ]);
  });
  it("decodifica Latin-1", () => {
    expect(decodeStatement(new Uint8Array([0x48, 0x69, 0x73, 0x74, 0xf3, 0x72, 0x69, 0x63, 0x6f]))).toBe("Histórico");
  });
  it("impressão digital distingue duas compras iguais no mesmo dia", () => {
    const row = { date: "2026-11-30", description: "Café", amount: -8, externalId: null, line: 2 };
    expect(rowFingerprint(row, 0)).not.toBe(rowFingerprint(row, 1));
  });
});

describe("lançamento rápido", () => {
  const today = "2026-11-30";
  it("frases", () => {
    expect(parseQuickEntry("gastei 150 de combustível ontem", today)).toMatchObject({ type: "EXPENSE", amount: 150, description: "Combustível", date: "2026-11-29" });
    expect(parseQuickEntry("recebi 2.300 de comissão", today)).toMatchObject({ type: "INCOME", amount: 2300, description: "Comissão" });
    expect(parseQuickEntry("notebook 4.800 em 10x no cartão", today)).toMatchObject({ amount: 4800, installments: 10, viaCard: true });
  });
  it("comprovante colado", () => {
    const r = parseQuickEntry("POSTO SHELL AV PAULISTA\nCNPJ 00.000.000/0001-00\n28/11/2026 14:32\nGASOLINA COMUM 32,5L\nVALOR TOTAL R$ 198,40\nCARTAO CREDITO", today);
    expect(r).toMatchObject({ amount: 198.4, date: "2026-11-28", description: "POSTO SHELL AV PAULISTA", viaCard: true });
  });
});

describe("categorias e análises", () => {
  const cats = [{ id: "c", name: "Combustível", kind: "EXPENSE" }, { id: "a", name: "Alimentação", kind: "EXPENSE" }, { id: "s", name: "Assinaturas", kind: "EXPENSE" }, { id: "k", name: "Comissões", kind: "INCOME" }];
  it("sugere por sinônimo e respeita o histórico", () => {
    expect(suggestCategory("POSTO SHELL", "EXPENSE", cats)?.id).toBe("c");
    expect(suggestCategory("IFOOD *RESTAURANTE", "EXPENSE", cats)?.id).toBe("a");
    expect(suggestCategory("Comissão BYD", "INCOME", cats)?.id).toBe("k");
    expect(suggestCategory("Loja X", "EXPENSE", cats, new Map([["loja x", "s"]]), "loja x")?.id).toBe("s");
  });
  it("chave de loja ignora datas, parcelas e números", () => {
    expect(merchantKey("NETFLIX.COM 12/03")).toBe("netflix");
    expect(merchantKey("Netflix")).toBe("netflix");
    expect(merchantKey("Notebook (3/10)")).toBe("notebook");
  });
  it("detecta recorrentes e ignora gastos irregulares", () => {
    const t = (d: string, desc: string, v: number) => ({ date: d, amount: v, type: "EXPENSE" as const, description: desc, category: null, installment: false, fromBill: false });
    const r = detectRecurring([
      t("2026-09-10", "NETFLIX.COM", 55.9), t("2026-10-10", "NETFLIX.COM", 55.9), t("2026-11-10", "Netflix", 59.9),
      t("2026-09-03", "Mercado", 300), t("2026-10-03", "Mercado", 900), t("2026-11-03", "Mercado", 200),
      t("2026-11-01", "Cinema", 40),
    ]);
    expect(r.map((x) => x.key)).toEqual(["netflix"]);
    expect(r[0].subscription).toBe(true);
  });
  it("variação contra a média dos 3 meses anteriores", () => {
    const v = categoryVariation({ Mercado: 900 }, [{ Mercado: 600 }, { Mercado: 600 }, { Mercado: 600 }]);
    expect(v[0]).toMatchObject({ name: "Mercado", average: 600, diff: 300, pct: 50 });
  });
  it("projeção soma médias e compromissos conhecidos", () => {
    const p = projectCashFlow({
      currentMonth: "2026-11", startBalance: 1000,
      history: [{ ym: "2026-08", income: 5000, expense: 3000 }, { ym: "2026-09", income: 5000, expense: 3000 }, { ym: "2026-10", income: 5000, expense: 3000 }],
      committed: { "2026-12": { expense: 2500, income: 0 }, "2027-01": { expense: 500, income: 0 } },
    }, 3);
    expect(p.map((m) => [m.ym, m.result, m.balance])).toEqual([["2026-12", -500, 500], ["2027-01", 1500, 2000], ["2027-02", 2000, 4000]]);
  });
});
