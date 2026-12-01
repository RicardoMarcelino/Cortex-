/**
 * Simulador local do Google (OAuth + Calendar API v3) — SOMENTE para testes.
 * Reproduz o que a sincronização usa: token, lista de agendas, listagem com syncToken (e 410 para token velho),
 * criação, edição com If-Match (412), leitura, exclusão, ocorrências de séries com singleEvents.
 * Uso direto: npx tsx tests/fake-google.ts 4100
 */
import { createServer, type IncomingMessage, type Server } from "node:http";

type Ev = Record<string, unknown> & { id: string; etag: string; updated: string; status: string; seq: number };
export type FakeGoogle = { server: Server; url: string; calendars: Map<string, Map<string, Ev>>; remoteEdit: (cal: string, id: string, patch: Record<string, unknown>) => Ev; remoteCreate: (cal: string, ev: Record<string, unknown>) => Ev; remoteCancel: (cal: string, id: string) => void; expireSyncTokens: () => void; requests: string[] };

export function startFakeGoogle(port = 0): Promise<FakeGoogle> {
  let seq = 1; let generation = 1; let idn = 1;
  const calendars = new Map<string, Map<string, Ev>>([["ricardo@teste.dev", new Map()], ["feriados", new Map()]]);
  const requests: string[] = [];
  const stamp = (e: Record<string, unknown>, id?: string): Ev => { const s = seq++; return { ...e, id: id ?? (e.id as string) ?? `g${idn++}`, etag: `"${s}"`, updated: new Date(Date.now() + s).toISOString(), status: (e.status as string) ?? "confirmed", seq: s } as Ev; };
  const body = (req: IncomingMessage) => new Promise<string>((ok) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => ok(b)); });

  const server = createServer(async (req, res) => {
    const u = new URL(req.url!, "http://x"); requests.push(`${req.method} ${u.pathname}`);
    const json = (code: number, j: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
    // OAuth
    if (u.pathname === "/o/oauth2/auth") { const r = new URL(u.searchParams.get("redirect_uri")!); r.searchParams.set("code", "fake-code"); r.searchParams.set("state", u.searchParams.get("state")!); res.writeHead(302, { location: r.toString() }); return res.end(); }
    if (u.pathname === "/token") { const p = new URLSearchParams(await body(req)); if (p.get("grant_type") === "authorization_code" && !p.get("code_verifier")) return json(400, { error: "invalid_request" }); return json(200, { access_token: `at-${seq++}`, refresh_token: "rt-1", expires_in: 3600, scope: "https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events" }); }
    if (u.pathname === "/revoke") return json(200, {});
    if (!req.headers.authorization?.startsWith("Bearer at-")) return json(401, { error: { message: "Invalid Credentials" } });
    const api = u.pathname.replace(/^\/calendar\/v3/, "");
    if (api === "/users/me/calendarList") return json(200, { items: [{ id: "ricardo@teste.dev", summary: "Ricardo", primary: true, accessRole: "owner" }, { id: "feriados", summary: "Feriados no Brasil", accessRole: "reader" }] });
    const m = api.match(/^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
    if (!m) return json(404, { error: { message: "not found" } });
    const cal = calendars.get(decodeURIComponent(m[1])); const id = m[2] ? decodeURIComponent(m[2]) : null;
    if (!cal) return json(404, { error: { message: "calendar not found" } });
    if (req.method === "GET" && !id) {
      const token = u.searchParams.get("syncToken");
      let since = 0;
      if (token) { const [g, s] = token.split(":").map(Number); if (g !== generation) return json(410, { error: { message: "Sync token is no longer valid" } }); since = s; }
      const items: Record<string, unknown>[] = [];
      for (const e of cal.values()) {
        if (e.seq <= since) continue;
        if (!token && e.status === "cancelled") continue;
        if (e.recurrence && u.searchParams.get("singleEvents") === "true") {
          // como o Google: com singleEvents a série vem expandida em ocorrências
          const start = new Date((e.start as { dateTime: string }).dateTime);
          for (let k = 0; k < 2; k++) { const s = new Date(start.getTime() + k * 7 * 86_400_000); const sid = `${e.id}_${s.toISOString().slice(0, 10).replaceAll("-", "")}`; items.push({ id: sid, etag: e.etag, status: "confirmed", recurringEventId: e.id, summary: e.summary, start: { dateTime: s.toISOString() }, end: { dateTime: new Date(s.getTime() + 3600_000).toISOString() }, originalStartTime: { dateTime: s.toISOString() }, updated: e.updated }); }
          continue;
        }
        const { seq: _s, ...pub } = e; void _s; items.push(pub);
      }
      return json(200, { items, nextSyncToken: `${generation}:${seq - 1}` });
    }
    if (req.method === "POST" && !id) { const ev = stamp(JSON.parse(await body(req))); cal.set(ev.id, ev); const { seq: _s, ...pub } = ev; void _s; return json(200, pub); }
    const cur = id ? cal.get(id) : undefined;
    if (!cur || (cur.status === "cancelled" && req.method !== "GET")) return json(404, { error: { message: "Not Found" } });
    if (req.method === "GET") { const { seq: _s, ...pub } = cur; void _s; return json(200, pub); }
    if (req.method === "PATCH") {
      const ifm = req.headers["if-match"]; if (ifm && ifm !== cur.etag) return json(412, { error: { message: "Precondition Failed" } });
      const ev = stamp({ ...cur, ...JSON.parse(await body(req)) }, cur.id); cal.set(ev.id, ev); const { seq: _s, ...pub } = ev; void _s; return json(200, pub);
    }
    if (req.method === "DELETE") { cal.set(cur.id, stamp({ ...cur, status: "cancelled" }, cur.id)); res.writeHead(204); return res.end(); }
    json(405, {});
  });

  return new Promise((ok) => server.listen(port, "127.0.0.1", () => {
    const addr = server.address() as { port: number };
    ok({
      server, url: `http://127.0.0.1:${addr.port}`, calendars, requests,
      remoteEdit: (c, id, patch) => { const cal = calendars.get(c)!; const ev = stamp({ ...cal.get(id)!, ...patch }, id); cal.set(id, ev); return ev; },
      remoteCreate: (c, e) => { const ev = stamp(e); calendars.get(c)!.set(ev.id, ev); return ev; },
      remoteCancel: (c, id) => { const cal = calendars.get(c)!; cal.set(id, stamp({ ...cal.get(id)!, status: "cancelled" }, id)); },
      expireSyncTokens: () => { generation++; },
    });
  }));
}

export function fakeGoogleEnv(url: string) {
  process.env.GOOGLE_OAUTH_AUTHORIZE_URL = `${url}/o/oauth2/auth`;
  process.env.GOOGLE_OAUTH_TOKEN_URL = `${url}/token`;
  process.env.GOOGLE_OAUTH_REVOKE_URL = `${url}/revoke`;
  process.env.GOOGLE_CALENDAR_API_URL = `${url}/calendar/v3`;
}

if (process.argv[1]?.endsWith("fake-google.ts")) {
  startFakeGoogle(Number(process.argv[2] ?? 4100)).then((f) => {
    console.log(`Simulador do Google em ${f.url}`);
    // painel de controle do teste de navegador: simula alterações feitas no app do Google
    createServer(async (req, res) => {
      const u = new URL(req.url!, "http://x"); const p = Object.fromEntries(u.searchParams);
      if (u.pathname === "/edit") f.remoteEdit(p.cal, p.id, { summary: p.summary });
      if (u.pathname === "/create") f.remoteCreate(p.cal, { summary: p.summary, start: { dateTime: p.start }, end: { dateTime: p.end } });
      if (u.pathname === "/cancel") f.remoteCancel(p.cal, p.id);
      if (u.pathname === "/dump") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify([...f.calendars.get(p.cal ?? "ricardo@teste.dev")!.values()])); }
      res.end("ok");
    }).listen(Number(process.argv[2] ?? 4100) + 1, "127.0.0.1");
  });
}
