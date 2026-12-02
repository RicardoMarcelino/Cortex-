"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** Volta uma página; se a pessoa chegou direto neste endereço (sem histórico), vai para o início. */
export function BackButton() {
  const router = useRouter();
  return (
    <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm text-slate-300 transition hover:border-neon/40 hover:text-ink">
      <ArrowLeft className="size-4" />Voltar
    </button>
  );
}
