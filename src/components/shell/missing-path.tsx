"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

const noop = () => () => {};

/** Mostra o endereço que não abriu (só o caminho, sem dados da busca); o React já escapa qualquer caractere estranho. */
export function MissingPath() {
  const path = usePathname();
  // No servidor o caminho de uma página "não encontrada" não é o digitado: só mostra depois de montar no navegador (evita divergência na hidratação).
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted || !path || path === "/") return null;
  const shown = path.length > 60 ? `${path.slice(0, 57)}...` : path;
  return <p className="mt-4 text-xs text-slate-500">Endereço procurado: <code data-missing-path className="rounded bg-wash/[0.06] px-1.5 py-0.5 font-mono text-slate-300">{shown}</code></p>;
}
