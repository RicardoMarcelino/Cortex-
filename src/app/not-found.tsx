import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-neon">Erro 404</p>
      <h1 className="mt-3 text-xl font-semibold text-slate-100">Esta página não existe</h1>
      <p className="mt-2 text-sm text-slate-400">O endereço pode ter mudado, ou o item foi apagado.</p>
      <Link href="/" className="mt-6 inline-flex h-10 items-center rounded-xl border border-neon/40 bg-neon/10 px-4 text-sm text-neon transition hover:bg-neon/20">Ir para o início</Link>
    </div>
  );
}
