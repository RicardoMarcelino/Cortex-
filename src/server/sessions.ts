import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";

/** Nome do cookie de sessão do Auth.js (prefixo __Secure- em HTTPS). */
export async function currentSessionToken() {
  const jar = await cookies();
  return jar.get("__Secure-authjs.session-token")?.value ?? jar.get("authjs.session-token")?.value ?? null;
}

/** Identificador público de uma sessão: o token nunca vai para a página, só o hash dele. */
export function sessionPublicId(token: string) {
  return createHash("sha256").update(token).digest("hex").slice(0, 24);
}
