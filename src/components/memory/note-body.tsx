import Link from "next/link";
import { CopyButton } from "./copy-button";
import type { MemType } from "@/lib/memory/detect";

/** Mostra o conteúdo sem interpretar HTML: blocos de código, [[ligações]] e links clicáveis. */
export function NoteBody({ type, content, language, linkMap }: { type: MemType; content: string; language: string | null; linkMap: Map<string, string> }) {
  if (!content.trim()) return <p className="text-sm text-slate-500">Sem conteúdo.</p>;
  if (type === "SNIPPET" || type === "PROMPT") {
    const vars = type === "PROMPT" ? [...new Set([...content.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))] : [];
    return (
      <div>
        <div className="mb-2 flex items-center justify-between gap-2"><span className="font-mono text-[11px] uppercase tracking-widest text-slate-500">{type === "PROMPT" ? "prompt" : language ?? "código"}</span><CopyButton text={content} /></div>
        <pre className="max-h-[60vh] overflow-auto rounded-xl border border-line bg-black/40 p-4 font-mono text-[13px] leading-relaxed text-cyan-50"><code>{content}</code></pre>
        {vars.length > 0 && <p className="mt-2 text-xs text-slate-400">Variáveis para trocar antes de usar: {vars.map((v) => <code key={v} className="mr-1 rounded bg-white/5 px-1.5 py-0.5 text-cyan-200">{`{{${v}}}`}</code>)}</p>}
      </div>
    );
  }
  const parts = content.split(/(\[\[[^\[\]\n]{1,200}\]\]|https?:\/\/[^\s<>"']+|```[\s\S]*?```)/g);
  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">
      {parts.map((p, i) => {
        if (p.startsWith("[[") && p.endsWith("]]")) { const t = p.slice(2, -2).trim(); const id = linkMap.get(t.toLowerCase()); return id ? <Link key={i} href={`/memoria/${id}`} className="text-neon underline-offset-2 hover:underline">{t}</Link> : <Link key={i} href={`/memoria/nova?titulo=${encodeURIComponent(t)}`} className="text-slate-400 underline decoration-dashed underline-offset-2" title="Nota ainda não existe: criar">{t}</Link>; }
        if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-sky-300 hover:underline">{p}</a>;
        if (p.startsWith("```")) return <pre key={i} className="my-2 overflow-auto rounded-xl border border-line bg-black/40 p-3 font-mono text-[13px] text-cyan-50">{p.replace(/^```[a-z0-9+#-]*\n?/i, "").replace(/```$/, "")}</pre>;
        return <span key={i}>{p}</span>;
      })}
    </div>
  );
}
