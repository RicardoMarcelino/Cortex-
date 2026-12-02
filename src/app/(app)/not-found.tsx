import { NotFoundView } from "@/components/shell/not-found-view";

export const metadata = { title: "Página não encontrada" };

/** Dentro do app (item apagado, nota de outra conta...): mantém o menu e o painel do Cortex em volta. */
export default function NotFound() {
  return <NotFoundView inApp />;
}
