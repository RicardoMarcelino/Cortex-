import type { FeedItem } from "@/server/domain/agenda/feed";

/** Cor e rótulo de cada tipo de item da linha do tempo. */
export function look(i: Pick<FeedItem, "kind" | "event" | "overdue">) {
  if (i.kind === "event") {
    const c = i.event?.project?.color ?? i.event?.color ?? (i.event?.context === "PROFESSIONAL" ? "#3b82f6" : "#00F0FF");
    return { color: c, label: i.event?.isImportantDate ? "data importante" : i.event?.context === "PROFESSIONAL" ? "profissional" : "pessoal" };
  }
  const map = { bill: ["#fb7185", "conta"], invoice: ["#f59e0b", "fatura"], task: ["#a78bfa", "tarefa"], milestone: ["#34d399", "marco"], project: ["#22d3ee", "prazo"] } as const;
  const [color, label] = map[i.kind];
  return { color: i.overdue ? "#ef4444" : color, label };
}
