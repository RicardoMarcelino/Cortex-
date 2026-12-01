"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { AlertTriangle, CalendarPlus, Check, CheckCircle2, Clock3, ListTodo, NotebookPen, Tags, Wallet, X, XCircle } from "lucide-react";
import { cancelAssistantAction, confirmAssistantAction } from "@/app/(app)/assistente/actions";
import { Button } from "@/components/ui/button";
import type { ActionCard as Card } from "@/server/domain/assistant/actions";
import { cn } from "@/lib/utils";

const ICON = { lancamento: Wallet, evento: CalendarPlus, tarefa: ListTodo, nota: NotebookPen, organizar: Tags } as const;

/**
 * Cartão de confirmação (Human-in-the-Loop). Nada é gravado antes do toque em "Confirmar".
 * "Gravado" só aparece quando o servidor devolve o registro criado no banco.
 */
export function ActionCard({ card: initial }: { card: Card }) {
  const [card, setCard] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const Icon = ICON[card.kind] ?? Wallet;

  const run = (fn: typeof confirmAssistantAction) => start(async () => {
    setError(null);
    const r = await fn(card.actionId);
    if (r.ok) setCard(r.card); else setError(r.error);
  });

  return (
    <div data-action-card={card.status} className={cn("mt-2 rounded-2xl border p-3.5 text-sm",
      card.status === "gravado" ? "border-emerald-400/30 bg-emerald-500/[0.06]" : card.status === "aguardando" ? "border-neon/30 bg-neon/[0.04]" : "border-line bg-white/[0.02]")}>
      <p className="flex items-center gap-2 font-medium text-white"><Icon className="size-4 text-neon" />{card.titulo}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {card.linhas.map((l) => (
          <div key={l.label} className="contents">
            <dt className="text-xs text-slate-500">{l.label}</dt>
            <dd className="min-w-0 break-words text-slate-200">{l.value}</dd>
          </div>
        ))}
      </dl>
      {card.avisos.length > 0 && card.status === "aguardando" && (
        <ul className="mt-2 space-y-1">{card.avisos.map((a) => <li key={a} className="flex gap-1.5 text-xs text-amber-200"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{a}</li>)}</ul>
      )}

      {card.status === "aguardando" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={pending} onClick={() => run(confirmAssistantAction)}><Check />{pending ? "Gravando..." : "Confirmar"}</Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(cancelAssistantAction)}><X />Cancelar</Button>
        </div>
      )}
      {card.status === "gravado" && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-emerald-200"><CheckCircle2 className="size-4" />Gravado.
          {card.link && <Link href={card.link} className="text-neon underline-offset-2 hover:underline">Abrir</Link>}
        </p>
      )}
      {card.status === "cancelado" && <p className="mt-3 flex items-center gap-2 text-slate-400"><XCircle className="size-4" />Cancelado. Nada foi gravado.</p>}
      {card.status === "expirado" && <p className="mt-3 flex items-center gap-2 text-slate-400"><Clock3 className="size-4" />Expirou sem confirmação. Nada foi gravado.</p>}
      {card.status === "falhou" && <p className="mt-3 flex items-start gap-2 text-rose-200"><XCircle className="mt-0.5 size-4 shrink-0" />Não foi gravado: {card.erro ?? "falha ao gravar"}.</p>}
      {error && <p className="mt-2 text-xs text-rose-200" role="alert">{error}</p>}
    </div>
  );
}
