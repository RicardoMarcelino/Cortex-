import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative z-10 grid min-h-dvh place-items-center p-5">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="glass rounded-2xl p-6 shadow-neon">{children}</div>
        <p className="mt-6 text-center text-xs tracking-wide text-slate-500">Pense melhor. Organize tudo. Construa o futuro.</p>
      </div>
    </main>
  );
}
