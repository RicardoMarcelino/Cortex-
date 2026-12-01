import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { hasEncryptionKey } from "@/server/crypto";
import { authorizeUrl, googleConfigured } from "@/server/integrations/google";
import { newPkce, redirectUri, STATE_COOKIE } from "@/server/integrations/google-connect";

/** Início da conexão com o Google Agenda (OAuth 2.0 com PKCE e "state" contra falsificação). */
export async function GET(req: NextRequest) {
  const session = await auth();
  const back = new URL("/agenda/conexoes", req.nextUrl);
  if (!session?.user?.id) return NextResponse.redirect(new URL("/entrar", req.nextUrl));
  if (!googleConfigured() || !hasEncryptionKey()) { back.searchParams.set("erro", "config"); return NextResponse.redirect(back); }
  const p = newPkce();
  const res = NextResponse.redirect(authorizeUrl({ state: p.state, codeChallenge: p.challenge, redirectUri: redirectUri(req.nextUrl.origin), loginHint: session.user.email }));
  res.cookies.set(STATE_COOKIE, `${p.state}.${p.verifier}.${session.user.id}`, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/api/integracoes/google", maxAge: 600 });
  return res;
}
