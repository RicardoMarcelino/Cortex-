import "server-only";
import { db } from "@/server/db";

/**
 * Backup completo dos dados do usuário, em JSON.
 * Regras: só o que é do próprio usuário; nunca segredos (senhas de acesso ao Google, chaves de push,
 * tokens de login, vetores de busca); os arquivos enviados à Memória não vão aqui (ficam no armazenamento).
 */
type Delegate = { findMany: (args: object) => Promise<unknown[]> };

/** [tabela do Prisma, rótulo no arquivo, colunas internas que ficam de fora] */
const OWNED: Array<[string, string, string[]?]> = [
  ["costCenter", "centros_de_custo"], ["financialAccount", "contas"], ["category", "categorias"], ["creditCard", "cartoes"],
  ["cardInvoice", "faturas"], ["installmentPlan", "parcelamentos"], ["recurringRule", "recorrencias"], ["transaction", "lancamentos"],
  ["bill", "contas_a_pagar"], ["debt", "dividas"], ["investment", "investimentos"], ["investmentSnapshot", "investimentos_historico"],
  ["asset", "bens"], ["netWorthSnapshot", "patrimonio_historico"], ["financialGoal", "metas"], ["goalContribution", "metas_aportes"],
  ["budget", "orcamentos"], ["importBatch", "importacoes"],
  ["event", "eventos"],
  ["project", "projetos"], ["milestone", "marcos"], ["projectMember", "equipe_dos_projetos"], ["task", "tarefas"],
  ["projectDocument", "documentos_dos_projetos", ["storageKey"]], ["projectDecision", "decisoes"],
  ["note", "notas", ["fileKey"]], ["tag", "etiquetas"],
  ["conversation", "conversas"], ["message", "mensagens"], ["assistantAction", "acoes_do_assistente"],
  ["notification", "avisos"], ["notificationPreference", "preferencias_de_avisos"], ["report", "relatorios"],
];

const SKIPPED = [
  "Chaves e tokens de acesso (Google, login, avisos no celular): por segurança nunca saem do servidor.",
  "Vetores da busca por significado: são recriados sozinhos a partir das suas notas.",
  "Arquivos enviados à Memória (fotos, PDFs): baixe-os na própria nota. Este backup traz só os dados.",
];

const ROW_CAP = 200_000;

export async function buildBackup(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, timezone: true, briefingTime: true, quietStart: true, quietEnd: true, createdAt: true },
  });
  const client = db as unknown as Record<string, Delegate>;
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  const truncated: string[] = [];

  for (const [model, label, omit] of OWNED) {
    const rows = await client[model].findMany({
      where: { userId },
      take: ROW_CAP + 1,
      ...(omit ? { omit: Object.fromEntries(omit.map((k) => [k, true])) } : {}),
    });
    if (rows.length > ROW_CAP) { rows.length = ROW_CAP; truncated.push(label); }
    data[label] = rows; counts[label] = rows.length;
  }
  // ligações nota ↔ etiqueta não têm dono direto: filtram pela nota
  data.notas_etiquetas = await client.noteTag.findMany({ where: { note: { userId } }, take: ROW_CAP });
  counts.notas_etiquetas = data.notas_etiquetas.length;
  // trilha de auditoria: só os eventos do próprio usuário (sem IP de terceiros)
  data.auditoria = await client.auditLog.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20_000, omit: { ip: true, userAgent: true } });
  counts.auditoria = data.auditoria.length;

  return {
    app: "CORTEX AI",
    formato: 1,
    geradoEm: new Date().toISOString(),
    usuario: user,
    contagens: counts,
    ...(truncated.length ? { truncado: truncated } : {}),
    naoIncluido: SKIPPED,
    dados: data,
  };
}

/** JSON.stringify que aceita BigInt (Decimal e datas já viram texto). */
export function toJson(value: unknown) {
  return JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
}
