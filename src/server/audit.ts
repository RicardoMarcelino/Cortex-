import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

type AuditInput = {
  userId: string | null;
  actor?: "USER" | "ASSISTANT" | "SYSTEM" | "INTEGRATION";
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/** Grava na trilha de auditoria (somente inserção). Nunca derruba a operação principal. */
export async function audit(input: AuditInput) {
  let ip: string | null = null;
  let userAgent: string | null = null;
  try {
    const h = await headers();
    ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip");
    userAgent = h.get("user-agent");
  } catch {
    // fora de uma requisição (cron, scripts)
  }
  try {
    await db.auditLog.create({
      data: { actor: "USER", ...input, ip: ip?.slice(0, 45) ?? null, userAgent },
    });
  } catch (e) {
    console.error("[cortex] falha ao auditar", input.action, e);
  }
}
