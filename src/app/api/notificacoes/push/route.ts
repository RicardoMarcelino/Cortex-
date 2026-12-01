import { z } from "zod";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { pushConfigured } from "@/server/domain/notifications/push";

export const dynamic = "force-dynamic";

const Sub = z.object({ endpoint: z.string().url().startsWith("https://").max(1000), keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }) });

/** Inscreve este aparelho para receber avisos no celular. */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Não autorizado" }, { status: 401 });
  if (!pushConfigured()) return Response.json({ error: "Avisos no celular desligados no servidor (faltam as chaves VAPID)." }, { status: 503 });
  const p = Sub.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Inscrição inválida." }, { status: 400 });
  const userId = session.user.id;
  if ((await db.pushSubscription.count({ where: { userId } })) >= 10) return Response.json({ error: "Limite de 10 aparelhos. Remova um antes." }, { status: 400 });
  const ua = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  // o mesmo endereço de push nunca fica com dois donos
  await db.pushSubscription.upsert({ where: { endpoint: p.data.endpoint }, create: { userId, endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth, userAgent: ua }, update: { userId, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth, userAgent: ua } });
  return Response.json({ ok: true, devices: await db.pushSubscription.count({ where: { userId } }) });
}

/** Desliga os avisos neste aparelho. */
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const p = z.object({ endpoint: z.string().max(1000) }).safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  const r = await db.pushSubscription.deleteMany({ where: { userId: session.user.id, endpoint: p.data.endpoint } });
  return Response.json({ ok: true, removed: r.count });
}
