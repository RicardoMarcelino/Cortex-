import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { auth } from "@/auth";
import { completeConnection, STATE_COOKIE } from "@/server/integrations/google-connect";
import { syncUser } from "@/server/domain/agenda/sync";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: NextRequest) {
  const back = new URL("/agenda/conexoes", req.nextUrl);
  const fail = (code: string) => { back.searchParams.set("erro", code); const r = NextResponse.redirect(back); r.cookies.delete({ name: STATE_COOKIE, path: "/api/integracoes/google" }); return r; };
  const session = await auth();
  if (!session?.user?.id) return NextResponse.redirect(new URL("/entrar", req.nextUrl));
  const q = req.nextUrl.searchParams;
  if (q.get("error")) return fail(q.get("error") === "access_denied" ? "negado" : "google");
  const [state, verifier, uid] = (req.cookies.get(STATE_COOKIE)?.value ?? "").split(".");
  const code = q.get("code");
  if (!state || !verifier || !code || !same(state, q.get("state") ?? "") || uid !== session.user.id) return fail("estado");
  try {
    await completeConnection(session.user.id, code, verifier, req.nextUrl.origin);
  } catch (e) {
    console.error("[cortex] google connect", e);
    back.searchParams.set("msg", e instanceof Error ? e.message.slice(0, 200) : "");
    return fail("troca");
  }
  const results = await syncUser(session.user.id).catch(() => []);
  back.searchParams.set("ok", "1");
  if (results.some((r) => r.error)) back.searchParams.set("aviso", "sync");
  const r = NextResponse.redirect(back);
  r.cookies.delete({ name: STATE_COOKIE, path: "/api/integracoes/google" });
  return r;
}
