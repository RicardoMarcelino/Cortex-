import Link from "next/link";
import { Compass } from "lucide-react";
import { NAV, isAvailable } from "@/lib/nav";
import { BackButton } from "./back-button";
import { MissingPath } from "./missing-path";

/**
 * Página 404: diz o que aconteceu em português simples, mostra o endereço que não abriu
 * e oferece caminhos de volta (início, voltar e atalhos para cada tela).
 */
export function NotFoundView({ inApp = false }: { inApp?: boolean }) {
  const links = NAV.filter(isAvailable);
  return (
    <div data-not-found className={inApp ? "mx-auto max-w-xl py-10 text-center" : "mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center px-6 py-10 text-center"}>
      <span className="grid size-14 place-items-center rounded-2xl border border-neon/30 bg-neon/10 text-neon shadow-neon"><Compass className="size-7" /></span>
      <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.25em] text-neon">Erro 404</p>
      <h1 className="mt-2 bg-gradient-to-r from-tech to-neon bg-clip-text text-5xl font-semibold tracking-tight text-transparent">404</h1>
      <h2 className="mt-3 text-xl font-semibold text-ink">Não encontrei esta página</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">O endereço pode ter mudado, ter sido digitado errado, ou o item foi apagado. Seus dados continuam seguros.</p>
      <MissingPath />
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/" className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-tech to-cyan-500 px-5 text-sm font-medium text-white shadow-[0_8px_30px_-10px_rgb(0_240_255/0.7)] transition hover:brightness-110">Ir para o início</Link>
        <BackButton />
      </div>
      <nav aria-label="Atalhos" className="mt-10 w-full border-t border-line pt-6">
        <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500">Ou vá direto para</p>
        <ul className="flex flex-wrap justify-center gap-2">
          {links.map((n) => {
            const Icon = n.icon;
            return (
              <li key={n.href}>
                <Link href={n.href} className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-1.5 text-sm text-slate-300 transition hover:border-neon/40 hover:text-ink"><Icon className="size-3.5 text-slate-500" />{n.label}</Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
