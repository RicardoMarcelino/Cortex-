import "server-only";
import webpush from "web-push";

/**
 * Envio de push (Web Push com chaves VAPID). As chaves ficam no servidor; só a pública vai ao navegador,
 * porque é ela que o celular usa para se inscrever (ela não dá acesso a nada).
 * CORTEX_PUSH_PROVIDER=fake → SOMENTE para testes: não envia nada, só registra.
 */
export type PushPayload = { title: string; body: string; link: string | null; tag: string };
export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushResult = "ok" | "gone" | "error";
export type PushSender = (target: PushTarget, payload: PushPayload) => Promise<PushResult>;

export const fakeSent: { endpoint: string; payload: PushPayload }[] = [];

export function pushConfigured() {
  if (process.env.CORTEX_PUSH_PROVIDER === "fake" && process.env.VERCEL_ENV !== "production") return true;
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || (process.env.CORTEX_PUSH_PROVIDER === "fake" ? "BFAKE-chave-publica-de-teste" : null);

let configured = false;
export const sendPush: PushSender = async (target, payload) => {
  if (process.env.CORTEX_PUSH_PROVIDER === "fake" && process.env.VERCEL_ENV !== "production") {
    fakeSent.push({ endpoint: target.endpoint, payload });
    return target.endpoint.includes("/gone/") ? "gone" : "ok";
  }
  if (!configured) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:cortex@example.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    configured = true;
  }
  try {
    await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 12, urgency: "normal", topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined });
    return "ok";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) return "gone"; // o celular cancelou a inscrição
    console.error("[cortex] push falhou", code, (e as Error).message);
    return "error";
  }
};
