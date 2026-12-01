"use client";

import { useState, useTransition } from "react";
import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { markAllReadAction } from "@/app/(app)/notificacoes/actions";
import { Button } from "@/components/ui/button";
import { refreshUnread } from "./bell";

/** Marca tudo como lido e já zera o contador do menu e do sino. */
export function MarkAllRead() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="flex items-center gap-2">
      {msg && <span role="status" className="text-xs text-emerald-200">{msg}</span>}
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { const r = await markAllReadAction(); setMsg(r.message ?? null); refreshUnread(); router.refresh(); })}>
        <CheckCheck />{pending ? "Marcando..." : "Marcar todos como lidos"}
      </Button>
    </span>
  );
}
