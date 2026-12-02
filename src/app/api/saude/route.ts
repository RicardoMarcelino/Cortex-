import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * Para monitor externo (ex.: UptimeRobot, gratuito): responde 200 se o app e o banco estão de pé.
 * Não pede login e não devolve nada sensível: só "ok" ou "falha".
 */
export async function GET() {
  const headers = { "cache-control": "no-store", "content-type": "application/json" };
  try {
    await db.$queryRaw`select 1`;
    return new Response(JSON.stringify({ status: "ok" }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({ status: "falha" }), { status: 503, headers });
  }
}
