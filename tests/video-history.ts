// Histórico extra de demonstração (isDemo = true) para o vídeo: 5 meses anteriores, meta e investimento.
import "dotenv/config";
async function main() {
  const { db } = await import("../src/server/db");
  const email = process.argv[2];
  const u = await db.user.findUniqueOrThrow({ where: { email } });
  const acc = await db.financialAccount.findFirstOrThrow({ where: { userId: u.id, name: "Conta principal" } });
  const cats = await db.category.findMany({ where: { userId: u.id } });
  const c = (n: string) => cats.find((x) => x.name === n)?.id ?? null;
  const proj = await db.project.findFirst({ where: { userId: u.id, slug: "apps-e-negocios-digitais" } });
  const rows: Record<string, unknown>[] = [];
  const add = (date: string, description: string, amount: number, type: "INCOME" | "EXPENSE", cat: string, extra: Record<string, unknown> = {}) =>
    rows.push({ userId: u.id, accountId: acc.id, date: new Date(date), description, amount: amount.toFixed(2), type, status: "PAID", categoryId: c(cat), isDemo: true, ...extra });
  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10"];
  months.forEach((m, k) => {
    add(`${m}-05`, "Salário", 7500, "INCOME", "Salário", { incomeKind: "SALARY" });
    add(`${m}-20`, "Comissão de vendas", [2100, 3400, 2800, 4100, 3650][k], "INCOME", "Comissões", { incomeKind: "COMMISSION" });
    add(`${m}-10`, "Aluguel", 1800, "EXPENSE", "Moradia");
    add(`${m}-12`, "Netflix", 55.9, "EXPENSE", "Assinaturas");
    add(`${m}-14`, "Spotify", 21.9, "EXPENSE", "Assinaturas");
    add(`${m}-08`, "Supermercado", [820, 760, 910, 870, 1040][k], "EXPENSE", "Alimentação");
    add(`${m}-16`, "Posto Shell", [380, 420, 360, 450, 610][k], "EXPENSE", "Combustível");
    add(`${m}-18`, "Energia elétrica", [210, 240, 260, 230, 280][k], "EXPENSE", "Moradia");
    add(`${m}-22`, "iFood", [160, 210, 190, 240, 320][k], "EXPENSE", "Alimentação");
    if (proj) add(`${m}-25`, "Hospedagem e domínios", 120, "EXPENSE", "Ferramentas e software", { projectId: proj.id, scope: "BUSINESS" });
  });
  await db.transaction.createMany({ data: rows as never });
  await db.investment.create({ data: { userId: u.id, name: "CDB Liquidez diária", type: "FIXED_INCOME", institution: "Banco demo", investedAmount: "12000.00", currentValue: "12640.30", startDate: new Date("2026-03-01"), isDemo: true } });
  await db.financialGoal.create({ data: { userId: u.id, name: "Reserva de emergência", targetAmount: "30000.00", currentAmount: "12640.30", targetDate: new Date("2027-12-31"), isDemo: true } });
  console.log(`${rows.length} lançamentos de histórico criados`);
  await db.$disconnect();
}
main();
