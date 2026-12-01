"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Abre a impressão do navegador; lá dá para salvar como PDF. */
export function PrintButton() {
  return <Button type="button" size="sm" variant="ghost" onClick={() => window.print()}><Printer />Imprimir ou salvar PDF</Button>;
}
