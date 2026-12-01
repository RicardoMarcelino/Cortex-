"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputCls, labelCls } from "@/components/forms/action-form";
import { signInWithEmail } from "../actions";

function Submit() {
  const { pending } = useFormStatus();
  return <Button type="submit" className="w-full" disabled={pending}><Mail />{pending ? "Enviando..." : "Receber link de acesso"}</Button>;
}

export function EmailForm({ voltar }: { voltar: string }) {
  const [state, action] = useActionState(signInWithEmail, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="voltar" value={voltar} />
      <div><label className={labelCls} htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required placeholder="voce@email.com" className={inputCls} /></div>
      <Submit />
      {state.error && <p role="alert" className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{state.error}</p>}
    </form>
  );
}
