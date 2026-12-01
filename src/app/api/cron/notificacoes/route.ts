import { timingSafeEqual } from "node:crypto";
import { runAll } from "@/server/domain/notifications/notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Agendamento da Vercel a cada 15 min (vercel.json → schedules). Exige o CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (secret.length < 16 || got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return new Response("Unauthorized", { status: 401 });
  }
  return Response.json(await runAll());
}
