"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RotateCcw } from "lucide-react";

/** Tela de erro amigável. Nunca mostra a mensagem técnica; só o código curto para você me passar. */
export function ErrorView({ error, reset, compact }: { error: Error & { digest?: string }; reset: () => void; compact?: boolean }) {
  useEffect(() => {
    // Só no console do navegador; nada é enviado para fora.
    console.error("[cortex]", error.digest ?? "sem-codigo");
  }, [error]);
  return (
    <div role="alert" className={compact ? "mx-auto max-w-md py-16 text-center" : "mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center"}>
      <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-rose-300">Algo deu errado</p>
      <h1 className="mt-3 text-xl font-semibold text-slate-100">O Cortex tropeçou nesta tela</h1>
      <p className="mt-2 text-sm text-slate-400">Seus dados estão seguros. Tente de novo; se repetir, me envie o código abaixo.</p>
      {error.digest && <p className="mt-3 font-mono text-xs text-slate-500">código: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="inline-flex h-10 items-center gap-2 rounded-xl border border-neon/40 bg-neon/10 px-4 text-sm text-neon transition hover:bg-neon/20">
          <RotateCcw className="size-4" /> Tentar de novo
        </button>
        <Link href="/" className="inline-flex h-10 items-center rounded-xl border border-line px-4 text-sm text-slate-300 transition hover:bg-white/5">Ir para o início</Link>
      </div>
    </div>
  );
}
