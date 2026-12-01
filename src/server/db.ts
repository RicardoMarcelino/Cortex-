import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

/**
 * Cliente Prisma único por processo (evita esgotar conexões no modo dev do Next.js).
 * Use `db` apenas em código de sistema (cron, auth, migrações).
 * Em rotas e Server Actions use SEMPRE `dbForUser(userId)`.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter, log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });
}

export const db = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/** Modelos sem dono direto (autenticação, ligação nota↔tag e auditoria, que é lida por consulta própria). */
const UNSCOPED = new Set<string>(["User", "Account", "Session", "VerificationToken", "Authenticator", "NoteTag", "AuditLog"]);
/** Todos os demais modelos têm a coluna userId e são isolados por usuário. */
const OWNED_MODELS = new Set<string>(Object.values(Prisma.ModelName).filter((m) => !UNSCOPED.has(m)));

const READ_OPS = new Set(["findFirst", "findFirstOrThrow", "findMany", "findUnique", "findUniqueOrThrow", "count", "aggregate", "groupBy", "updateMany", "deleteMany", "update", "delete", "upsert"]);

/**
 * Cliente "carimbado" com o usuário logado: toda leitura, atualização e exclusão
 * recebe `where.userId = <usuário>` e toda criação recebe `data.userId = <usuário>`.
 * Mesmo que alguém envie o id de um registro de outra pessoa, a consulta não o encontra.
 */
export function dbForUser(userId: string) {
  if (!userId) throw new Error("dbForUser: usuário não informado");
  return db.$extends({
    name: "cortex-user-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !OWNED_MODELS.has(model)) return query(args);
          const a = (args ?? {}) as Record<string, unknown>;

          if (READ_OPS.has(operation)) {
            const where = (a.where ?? {}) as Record<string, unknown>;
            if (operation === "findUnique" || operation === "findUniqueOrThrow" || operation === "update" || operation === "delete" || operation === "upsert") {
              // where único + filtro de dono (Prisma aceita filtros extras em WhereUniqueInput)
              a.where = { ...where, userId };
            } else {
              a.where = { AND: [where, { userId }] };
            }
          }
          if (operation === "create" || operation === "upsert") {
            const key = operation === "create" ? "data" : "create";
            a[key] = { ...(a[key] as object), userId };
          }
          if (operation === "createMany" || operation === "createManyAndReturn") {
            const data = a.data as object | object[];
            a.data = Array.isArray(data) ? data.map((d) => ({ ...d, userId })) : { ...data, userId };
          }
          if ((operation === "update" || operation === "updateMany" || operation === "upsert") && a.data && typeof a.data === "object") {
            // ninguém troca o dono de um registro
            delete (a.data as Record<string, unknown>).userId;
            if (operation === "upsert" && a.update) delete (a.update as Record<string, unknown>).userId;
          }
          return query(a);
        },
      },
    },
  });
}

export type ScopedDb = ReturnType<typeof dbForUser>;
