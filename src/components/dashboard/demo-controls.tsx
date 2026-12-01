"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Database, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clearDemoAction, loadDemoAction, type FormState } from "@/app/(app)/actions";

function Pending({ children, pendingText, variant = "primary", confirm }: { children: React.ReactNode; pendingText: string; variant?: "primary" | "danger" | "ghost"; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" variant={variant} disabled={pending}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {pending ? pendingText : children}
    </Button>
  );
}

function Feedback({ s }: { s: FormState }) {
  if (s.error) return <span role="alert" className="text-xs text-rose-300">{s.error}</span>;
  if (s.ok && s.message) return <span role="status" className="text-xs text-emerald-300">{s.message}</span>;
  return null;
}

export function LoadDemoButton() {
  const [state, action] = useActionState(async () => loadDemoAction(), {} as FormState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <Pending pendingText="Carregando..."><Database />Carregar dados de demonstração</Pending>
      <Feedback s={state} />
    </form>
  );
}

export function ClearDemoButton() {
  const [state, action] = useActionState(async () => clearDemoAction(), {} as FormState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <Pending variant="danger" pendingText="Limpando..." confirm="Apagar todos os [DADOS DE DEMONSTRAÇÃO]? Seus dados reais não serão tocados.">
        <Trash2 />Limpar tudo
      </Pending>
      <Feedback s={state} />
    </form>
  );
}
