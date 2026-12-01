export const metadata = { title: "Sem conexão" };

/** Mostrada pelo service worker quando não há internet. */
export default function Offline() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon">CORTEX AI</p>
        <h1 className="mt-3 text-2xl font-semibold text-white">Sem conexão agora</h1>
        <p className="mt-2 max-w-sm text-sm text-slate-400">Seus dados ficam seguros no servidor e não são guardados no aparelho. Quando a internet voltar, é só tocar em Tentar de novo.</p>
        {/* recarrega de verdade (sem conexão, a navegação do app não funciona) */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-neon px-5 text-sm font-medium text-void">Tentar de novo</a>
      </div>
    </main>
  );
}
