import { timingSafeEqual } from "node:crypto";
import { syncAll } from "@/server/domain/agenda/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Chamado pelo agendamento da Vercel (vercel.json → schedules). Exige o CRON_SECRET no cabeçalho Authorization. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (secret.length < 16 || got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const r = await syncAll();
  return Response.json(r);
}
