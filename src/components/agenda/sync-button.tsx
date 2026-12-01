"use client";

import { useActionState } from "react";
import { RefreshCw } from "lucide-react";
import { syncNowAction } from "@/app/(app)/agenda/actions";
import type { FormState } from "@/app/(app)/actions";
import { cn } from "@/lib/utils";

function ago(iso: string | null) {
  if (!iso) return "nunca sincronizado";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? "sincronizado agora" : m < 60 ? `sincronizado há ${m} min` : `sincronizado há ${Math.round(m / 60)} h`;
}

export function SyncButton({ lastSync, pending }: { lastSync: string | null; pending: number }) {
  const [state, action, busy] = useActionState(async () => syncNowAction(), {} as FormState);
  return (
    <form action={action} className="flex items-center gap-2">
      <span className={cn("hidden text-xs sm:block", state.error ? "text-rose-300" : state.ok ? "text-emerald-300" : "text-slate-500")} role="status">
        {state.error ?? state.message ?? `${ago(lastSync)}${pending ? ` · ${pending} aguardando envio` : ""}`}
      </span>
      <button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-3 text-sm text-slate-200 hover:border-neon/40 disabled:opacity-60">
        <RefreshCw className={cn("size-4", busy && "animate-spin")} />{busy ? "Sincronizando..." : "Sincronizar"}
      </button>
    </form>
  );
}
