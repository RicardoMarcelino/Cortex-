"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Botão de formulário que pede confirmação antes de enviar (exclusões e pagamentos). */
export function ConfirmSubmit({ children, message, className, title, name, value }: { children: ReactNode; message?: string; className?: string; title?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} title={title} aria-label={title}
      className={cn("inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition disabled:opacity-50", className)}
      onClick={(e) => { if (message && !window.confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
