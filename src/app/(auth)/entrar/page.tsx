import { authMethods } from "@/auth";
import { Button } from "@/components/ui/button";
import { Welcome } from "@/components/welcome";
import { signInWithGoogle } from "../actions";
import { EmailForm } from "./email-form";

export const metadata = { title: "Entrar" };

const ERRORS: Record<string, string> = {
  Verification: "Este link expirou ou já foi usado. Peça um novo.",
  OAuthAccountNotLinked: "Este e-mail já entrou de outra forma. Use o mesmo método da primeira vez.",
  AccessDenied: "Acesso negado.",
  Configuration: "Login indisponível: verifique a configuração do servidor.",
  NaoAutorizado: "Este e-mail não tem acesso a este Cortex.",
  MuitosPedidos: "Muitos pedidos de link em pouco tempo. Espere 15 minutos e tente de novo.",
};

export default async function Entrar({ searchParams }: { searchParams: Promise<{ voltar?: string; error?: string }> }) {
  const { voltar = "/", error } = await searchParams;
  const nenhum = !authMethods.google && !authMethods.email;
  return (
    <>
      <Welcome />
      <h1 className="text-xl font-semibold text-white">Entrar no Cortex</h1>
      <p className="mb-6 mt-1 text-sm text-slate-400">Seu centro de comando pessoal e empresarial.</p>

      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{ERRORS[error] ?? "Não foi possível entrar. Tente novamente."}</p>}

      {authMethods.google && (
        <form action={signInWithGoogle}>
          <input type="hidden" name="voltar" value={voltar} />
          <Button type="submit" variant="ghost" size="lg" className="w-full">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z" /></svg>
            Continuar com Google
          </Button>
        </form>
      )}

      {authMethods.google && authMethods.email && (
        <div className="my-5 flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-line" />ou<span className="h-px flex-1 bg-line" /></div>
      )}

      {authMethods.email && <EmailForm voltar={voltar} />}

      {nenhum && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-4 text-sm text-amber-100">
          Nenhuma forma de login configurada. Preencha no <code>.env</code> as chaves do Google (<code>AUTH_GOOGLE_ID</code> e <code>AUTH_GOOGLE_SECRET</code>)
          ou do Resend (<code>AUTH_RESEND_KEY</code> e <code>AUTH_EMAIL_FROM</code>) e reinicie o servidor.
        </div>
      )}
    </>
  );
}
