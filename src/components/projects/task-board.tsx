import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Trash2 } from "lucide-react";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { TASK_LABEL } from "@/lib/projects/health";
import { dateBR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { moveTaskAction, trashTaskAction } from "@/app/(app)/projetos/actions";

export type BoardTask = { id: string; title: string; status: "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE" | "CANCELED"; priority: string; dueDate: string | null; milestone: string | null; assignee: string | null; estimateMinutes: number | null; isDemo: boolean };

const COLS = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"] as const;
const PRIO = { URGENT: ["bg-rose-400", "urgente"], HIGH: ["bg-amber-400", "alta"], MEDIUM: ["bg-sky-400", "média"], LOW: ["bg-slate-500", "baixa"] } as Record<string, [string, string]>;

function Move({ id, to, children, title }: { id: string; to: string; children: React.ReactNode; title: string }) {
  return <form action={moveTaskAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={to} /><ConfirmSubmit title={title} className="text-slate-400 hover:bg-white/5 hover:text-white">{children}</ConfirmSubmit></form>;
}

export function TaskBoard({ tasks, slug, today }: { tasks: BoardTask[]; slug: string; today: string }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {COLS.map((col, ci) => {
        const list = tasks.filter((t) => t.status === col);
        return (
          <section key={col} aria-label={TASK_LABEL[col]} className={cn("rounded-2xl border border-line bg-white/[0.015] p-3", col === "BLOCKED" && list.length && "border-amber-400/30")}>
            <h3 className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{TASK_LABEL[col]}<span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">{list.length}</span></h3>
            <ul className="space-y-2">
              {list.length === 0 && <li className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-xs text-slate-600">vazio</li>}
              {(col === "DONE" ? list.slice(0, 15) : list).map((t) => {
                const late = t.dueDate && t.dueDate < today && col !== "DONE";
                const [dot, plabel] = PRIO[t.priority] ?? PRIO.MEDIUM;
                return (
                  <li key={t.id} className="rounded-xl border border-line bg-abyss/60 p-2.5">
                    <Link href={`/projetos/${slug}/tarefa/${t.id}`} className={cn("block text-sm hover:text-neon", col === "DONE" ? "text-slate-400 line-through" : "text-slate-100")}>{t.title}</Link>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1"><span className={cn("size-1.5 rounded-full", dot)} />{plabel}</span>
                      {t.dueDate && <span className={late ? "text-rose-300" : ""}>{late ? "atrasada · " : ""}{dateBR(t.dueDate)}</span>}
                      {t.milestone && <span>{t.milestone}</span>}{t.assignee && <span>{t.assignee}</span>}
                      {t.estimateMinutes ? <span>{(t.estimateMinutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h</span> : null}
                      {t.isDemo && <span className="text-amber-300">demo</span>}
                    </p>
                    <div className="mt-1.5 flex items-center gap-0.5">
                      {ci > 0 && <Move id={t.id} to={COLS[ci - 1]} title={`Mover para ${TASK_LABEL[COLS[ci - 1]]}`}><ArrowLeft className="size-3.5" /></Move>}
                      {ci < 3 && <Move id={t.id} to={COLS[ci + 1]} title={`Mover para ${TASK_LABEL[COLS[ci + 1]]}`}><ArrowRight className="size-3.5" /></Move>}
                      {col !== "DONE" && <Move id={t.id} to="DONE" title="Concluir"><Check className="size-3.5" /></Move>}
                      <form action={trashTaskAction} className="ml-auto"><input type="hidden" name="id" value={t.id} />
                        <ConfirmSubmit title="Enviar para a lixeira" message={`Enviar "${t.title}" para a lixeira?`} className="text-slate-500 hover:text-rose-300"><Trash2 className="size-3.5" /></ConfirmSubmit></form>
                    </div>
                  </li>
                );
              })}
              {col === "DONE" && list.length > 15 && <li className="text-center text-xs text-slate-500">+{list.length - 15} concluídas</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
