import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@/server/db";
import { provisionUserWorkspace } from "@/server/seed/initial-workspace";
import { audit } from "@/server/audit";

/** Formas de login disponíveis: cada uma liga sozinha quando suas chaves estão no .env. */
export const authMethods = {
  google: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
  email: Boolean(process.env.AUTH_RESEND_KEY && process.env.AUTH_EMAIL_FROM),
};

/** Lista de e-mails autorizados (vazia = qualquer um pode criar conta, só para desenvolvimento). */
export function allowedEmails(): string[] {
  return (process.env.CORTEX_ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
export function emailAllowed(address: string) {
  const list = allowedEmails();
  return list.length === 0 || list.includes(address.trim().toLowerCase());
}

const providers: NextAuthConfig["providers"] = [];
if (authMethods.google) {
  providers.push(Google({
    // Escopos mínimos agora; o acesso ao Google Agenda é pedido à parte na Etapa 10.
    authorization: { params: { prompt: "select_account" } },
  }));
}
if (authMethods.email) {
  providers.push(Resend({ from: process.env.AUTH_EMAIL_FROM, maxAge: 15 * 60 }));
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  providers,
  trustHost: true,
  session: {
    strategy: "database",
    maxAge: 30 * 24 * 60 * 60, // 30 dias
    updateAge: 24 * 60 * 60,   // renova a validade 1x por dia de uso
  },
  pages: { signIn: "/entrar", verifyRequest: "/entrar/verificar", error: "/entrar" },
  callbacks: {
    /**
     * Quem pode entrar. CORTEX_ALLOWED_EMAILS="voce@email.com,outra@email.com" fecha o Cortex só para esses
     * endereços (recomendado no ar: um estranho com o link não cria conta nem gasta sua IA).
     * E-mails de login: no máximo 3 por endereço a cada 15 min e 30 por hora no total (anti-spam).
     */
    async signIn({ user, email }) {
      const address = (user.email ?? "").trim().toLowerCase();
      if (!emailAllowed(address)) return "/entrar?error=NaoAutorizado";
      if (email?.verificationRequest) {
        // o link vale 15 min: token ainda válido = pedido feito nos últimos 15 min
        const now = Date.now();
        const [mine, all] = await Promise.all([
          db.verificationToken.count({ where: { identifier: address, expires: { gt: new Date(now) } } }),
          db.verificationToken.count({ where: { expires: { gt: new Date(now - 45 * 60_000) } } }),
        ]);
        if (mine >= 3 || all >= 30) return "/entrar?error=MuitosPedidos";
      }
      return true;
    },
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
  events: {
    // Primeiro login: prepara categorias, centros de custo e os 5 espaços iniciais.
    async createUser({ user }) {
      if (!user.id) return;
      await db.$transaction((tx) => provisionUserWorkspace(tx, user.id!));
      await audit({ userId: user.id, actor: "SYSTEM", action: "user.created", entityType: "User", entityId: user.id });
    },
    async signIn({ user, account }) {
      if (user.id) await audit({ userId: user.id, actor: "USER", action: "auth.sign_in", entityType: "User", entityId: user.id, after: { provider: account?.provider ?? null } });
    },
  },
});
