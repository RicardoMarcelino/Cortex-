import "server-only";
import { db } from "@/server/db";
import { decrypt, encrypt } from "@/server/crypto";
import type { GoogleEvent } from "@/lib/agenda/google-map";

/**
 * Cliente mínimo do Google (OAuth 2.0 + Calendar API v3) com fetch.
 * Os endereços podem ser trocados por variáveis de ambiente SOMENTE para testes com o simulador local.
 */
const cfg = () => ({
  clientId: process.env.AUTH_GOOGLE_ID ?? "",
  clientSecret: process.env.AUTH_GOOGLE_SECRET ?? "",
  authorizeUrl: process.env.GOOGLE_OAUTH_AUTHORIZE_URL || "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: process.env.GOOGLE_OAUTH_TOKEN_URL || "https://oauth2.googleapis.com/token",
  revokeUrl: process.env.GOOGLE_OAUTH_REVOKE_URL || "https://oauth2.googleapis.com/revoke",
  api: (process.env.GOOGLE_CALENDAR_API_URL || "https://www.googleapis.com/calendar/v3").replace(/\/$/, ""),
});

/** Permissões pedidas: ler a lista de agendas e ler/gravar eventos. Nada de Gmail ou Drive. */
export const CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar.calendarlist.readonly", "https://www.googleapis.com/auth/calendar.events"];

export const googleConfigured = () => Boolean(cfg().clientId && cfg().clientSecret);

export class GoogleError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string; loginHint?: string | null }) {
  const u = new URL(cfg().authorizeUrl);
  u.search = new URLSearchParams({
    client_id: cfg().clientId, redirect_uri: p.redirectUri, response_type: "code", scope: CALENDAR_SCOPES.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state: p.state, code_challenge: p.codeChallenge, code_challenge_method: "S256",
    ...(p.loginHint ? { login_hint: p.loginHint } : {}),
  }).toString();
  return u.toString();
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; scope?: string; id_token?: string };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const r = await fetch(cfg().tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: cfg().clientId, client_secret: cfg().clientSecret, ...body }), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(r.status, `Google recusou o token: ${j.error_description ?? j.error ?? r.status}`);
  return j as TokenResponse;
}

export const exchangeCode = (code: string, redirectUri: string, verifier: string) => tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });

export async function revokeToken(token: string) {
  await fetch(cfg().revokeUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) }).catch(() => undefined);
}

/** Token de acesso válido; renova com o refresh token (cifrado no banco) quando faltam menos de 2 minutos. */
export async function accessTokenFor(integrationId: string): Promise<string> {
  const it = await db.integration.findUniqueOrThrow({ where: { id: integrationId } });
  if (it.accessTokenEnc && it.tokenExpiresAt && it.tokenExpiresAt.getTime() - Date.now() > 120_000) return decrypt(it.accessTokenEnc);
  if (!it.refreshTokenEnc) throw new GoogleError(401, "Conexão com o Google expirou. Conecte de novo.");
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(it.refreshTokenEnc) });
    await db.integration.update({ where: { id: it.id }, data: { accessTokenEnc: encrypt(t.access_token), tokenExpiresAt: new Date(Date.now() + t.expires_in * 1000), status: "active", lastError: null, ...(t.refresh_token ? { refreshTokenEnc: encrypt(t.refresh_token) } : {}) } });
    return t.access_token;
  } catch (e) {
    if (e instanceof GoogleError && (e.status === 400 || e.status === 401)) await db.integration.update({ where: { id: it.id }, data: { status: "revoked", lastError: "O acesso ao Google foi revogado ou expirou. Conecte de novo." } });
    throw e;
  }
}

async function api<T>(token: string, path: string, init: RequestInit & { query?: Record<string, string | undefined> } = {}): Promise<T> {
  const u = new URL(cfg().api + path);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) u.searchParams.set(k, v);
  const r = await fetch(u, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) }, cache: "no-store" });
  if (r.status === 204) return undefined as T;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(r.status, j?.error?.message ?? `Google Calendar respondeu ${r.status}`);
  return j as T;
}

const cal = (id: string) => `/calendars/${encodeURIComponent(id)}/events`;

export const google = {
  listCalendars: (token: string) => api<{ items: { id: string; summary: string; primary?: boolean; accessRole: string }[] }>(token, "/users/me/calendarList", { query: { minAccessRole: "reader" } }),
  listEvents: (token: string, calendarId: string, q: { syncToken?: string; timeMin?: string; timeMax?: string; pageToken?: string }) =>
    api<{ items: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }>(token, cal(calendarId), { query: { singleEvents: "true", showDeleted: "true", maxResults: "250", ...q } }),
  insertEvent: (token: string, calendarId: string, ev: GoogleEvent) => api<GoogleEvent>(token, cal(calendarId), { method: "POST", body: JSON.stringify(ev) }),
  patchEvent: (token: string, calendarId: string, id: string, ev: GoogleEvent, etag?: string | null) =>
    api<GoogleEvent>(token, `${cal(calendarId)}/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(ev), headers: etag ? { "if-match": etag } : {} }),
  getEvent: (token: string, calendarId: string, id: string) => api<GoogleEvent>(token, `${cal(calendarId)}/${encodeURIComponent(id)}`),
  deleteEvent: (token: string, calendarId: string, id: string) => api<void>(token, `${cal(calendarId)}/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
