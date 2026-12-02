import { NextResponse } from "next/server";
import { auth } from "@/auth";

// Rotas abertas sem login.
const PUBLIC = ["/entrar", "/boas-vindas", "/api/auth", "/api/cron", "/api/saude", "/offline", "/manifest.webmanifest"]; // /api/cron exige CRON_SECRET

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const logged = Boolean(req.auth?.user);

  if (!logged && !isPublic) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
    }
    const url = new URL("/entrar", req.nextUrl);
    if (pathname !== "/") url.searchParams.set("voltar", pathname + search);
    return NextResponse.redirect(url);
  }
  if (logged && pathname === "/entrar") return NextResponse.redirect(new URL("/", req.nextUrl));
  return NextResponse.next();
});

export const config = {
  // Sessões ficam no banco: o middleware roda no runtime Node.js para consultá-lo.
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|avatar/|sw.js|.*\\.(?:png|jpg|jpeg|webp|svg|ico)$).*)"],
};
