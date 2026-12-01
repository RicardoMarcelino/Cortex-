import { BookOpen, Code2, FileText, Lightbulb, Link2, Mic, NotebookPen, Quote, Sparkles, Tag } from "lucide-react";
import type { MemType } from "@/lib/memory/detect";

const ICON: Partial<Record<MemType, [typeof Lightbulb, string]>> = {
  IDEA: [Lightbulb, "text-amber-300"], LINK: [Link2, "text-sky-300"], SNIPPET: [Code2, "text-emerald-300"], PROMPT: [Sparkles, "text-violet-300"],
  SUMMARY: [BookOpen, "text-cyan-300"], GLOSSARY: [Quote, "text-pink-300"], VOICE: [Mic, "text-rose-300"], DOCUMENT: [FileText, "text-slate-300"],
};
export function TypeIcon({ type, className = "size-4" }: { type: MemType; className?: string }) {
  const [I, c] = ICON[type] ?? [NotebookPen, "text-slate-300"];
  return <I className={`${className} shrink-0 ${c}`} aria-hidden="true" />;
}
export { Tag as TagIcon };
