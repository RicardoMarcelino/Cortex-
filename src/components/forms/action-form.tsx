"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/(app)/actions";
import { Button, type ButtonProps } from "@/components/ui/button";

export function ActionForm({ action, children, className, resetOnSuccess }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; children: ReactNode; className?: string; resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (resetOnSuccess && state.ok) ref.current?.reset(); }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state.error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{state.error}</p>}
      {state.ok && state.message && <p role="status" className="mt-3 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{state.message}</p>}
    </form>
  );
}

export function SubmitButton({ children, pendingText = "Salvando...", ...props }: ButtonProps & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending} {...props}>{pending ? pendingText : children}</Button>;
}

export const inputCls = "h-11 w-full rounded-xl border border-line bg-white/[0.03] px-3.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-neon/50 focus:ring-2 focus:ring-neon/15";
export const labelCls = "mb-1.5 block font-mono text-[10px] uppercase tracking-[0.2em] text-slate-400";
