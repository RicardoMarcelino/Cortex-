import { FinanceTabs } from "@/components/finance/tabs";

export default function FinancasLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <header className="mb-5">
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Módulo B</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Inteligência Financeira</h1>
      </header>
      <FinanceTabs />
      {children}
    </div>
  );
}
