import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/server/db";
import { encrypt } from "@/server/crypto";
import { CALENDAR_SCOPES, exchangeCode, google } from "./google";

export const STATE_COOKIE = "cortex_gcal";

export function redirectUri(origin: string) {
  return `${(process.env.AUTH_URL || origin).replace(/\/$/, "")}/api/integracoes/google/callback`;
}

export function newPkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { state: randomBytes(16).toString("base64url"), verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

/** Troca o código pelo token, confere as permissões, grava tudo cifrado e lista as agendas da conta. */
export async function completeConnection(userId: string, code: string, verifier: string, origin: string) {
  const t = await exchangeCode(code, redirectUri(origin), verifier);
  const granted = (t.scope ?? "").split(" ");
  if (!granted.includes("https://www.googleapis.com/auth/calendar.events")) throw new Error("Você não autorizou o acesso aos eventos. Tente de novo e marque a permissão do Google Agenda.");
  const cals = await google.listCalendars(t.access_token);
  const primary = cals.items.find((c) => c.primary) ?? cals.items[0];
  if (!primary) throw new Error("Nenhuma agenda encontrada nesta conta Google.");

  return db.$transaction(async (tx) => {
    const data = { scopes: granted.filter((s) => CALENDAR_SCOPES.includes(s)), accessTokenEnc: encrypt(t.access_token), tokenExpiresAt: new Date(Date.now() + t.expires_in * 1000), status: "active", lastError: null, ...(t.refresh_token ? { refreshTokenEnc: encrypt(t.refresh_token) } : {}) };
    const integration = await tx.integration.upsert({
      where: { userId_provider_externalAccount: { userId, provider: "GOOGLE_CALENDAR", externalAccount: primary.id } },
      create: { userId, provider: "GOOGLE_CALENDAR", externalAccount: primary.id, ...data }, update: data,
    });
    if (!integration.refreshTokenEnc) throw new Error("O Google não enviou a autorização permanente. Remova o acesso do Cortex na sua conta Google e conecte de novo.");
    const existing = await tx.calendarConnection.findFirst({ where: { userId, isPrimary: true } });
    for (const c of cals.items) {
      const isPrimary = c.id === primary.id && (!existing || existing.integrationId === integration.id);
      await tx.calendarConnection.upsert({
        where: { integrationId_googleCalendarId: { integrationId: integration.id, googleCalendarId: c.id } },
        create: { userId, integrationId: integration.id, googleCalendarId: c.id, name: c.summary.slice(0, 120), isPrimary, syncEnabled: isPrimary },
        update: { name: c.summary.slice(0, 120) },
      });
    }
    await tx.auditLog.create({ data: { userId, actor: "USER", action: "integration.google_calendar.connected", entityType: "Integration", entityId: integration.id, after: { account: primary.id, calendars: cals.items.length } } });
    return integration;
  });
}
