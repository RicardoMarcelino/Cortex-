import { auth } from "@/auth";
import { db } from "@/server/db";
import { audit } from "@/server/audit";
import { buildBackup, toJson } from "@/server/domain/export/export-all";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Baixa um backup JSON com todos os seus dados. Limite: 3 por hora. */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return new Response("Não autorizado", { status: 401 });

  const recent = await db.auditLog.count({ where: { userId, action: "EXPORT_ALL", createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
  if (recent >= 3) return new Response("Muitos backups seguidos. Tente de novo em até 1 hora.", { status: 429, headers: { "retry-after": "3600" } });

  const backup = await buildBackup(userId);
  await audit({ userId, action: "EXPORT_ALL", entityType: "User", entityId: userId, after: { contagens: backup.contagens } });

  const name = `cortex-backup-${backup.geradoEm.slice(0, 10)}.json`;
  return new Response(toJson(backup), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store" },
  });
}
