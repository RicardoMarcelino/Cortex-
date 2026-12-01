"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); } catch { setOk(false); } }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 text-xs text-slate-300 hover:border-neon/40 hover:text-white">
      {ok ? <><Check className="size-3.5 text-emerald-300" />Copiado</> : <><Copy className="size-3.5" />{label}</>}
    </button>
  );
}
