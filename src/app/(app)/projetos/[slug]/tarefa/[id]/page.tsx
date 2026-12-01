import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { Card } from "@/components/ui/card";
import { TaskForm } from "@/components/projects/task-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { dateOnly } from "@/lib/tz";
import { trashTaskAction, updateTaskAction } from "../../../actions";

export const metadata = { title: "Tarefa" };
export const dynamic = "force-dynamic";

export default async function Tarefa({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { userId } = await currentUser();
  const t = await db.task.findFirst({ where: { id, userId, deletedAt: null, project: { slug, userId, deletedAt: null } }, include: { project: { include: { milestones: { orderBy: { position: "asc" } }, members: true } } } });
  if (!t || !t.project) notFound();
  const p = t.project;
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/projetos/${slug}?aba=tarefas`} className="text-sm text-neon">← {p.name}</Link>
      <Card title="Editar tarefa" className="mt-3" action={t.completedAt ? <span className="text-xs text-emerald-300">feita em {t.completedAt.toLocaleDateString("pt-BR")}</span> : undefined}>
        <TaskForm action={updateTaskAction} projectId={p.id} slug={slug} submit="Salvar tarefa" milestones={p.milestones.map((m) => ({ id: m.id, name: m.name }))} members={p.members.map((m) => ({ id: m.id, name: m.name }))}
          t={{ id: t.id, title: t.title, description: t.description, priority: t.priority, status: t.status, dueDate: t.dueDate ? dateOnly(t.dueDate) : null, milestoneId: t.milestoneId, assigneeId: t.assigneeId, estimateMinutes: t.estimateMinutes }} />
      </Card>
      <form action={trashTaskAction} className="mt-4"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value={`/projetos/${slug}?aba=tarefas`} />
        <ConfirmSubmit message={`Enviar "${t.title}" para a lixeira?`} className="h-9 border border-rose-400/30 px-3 text-sm text-rose-200 hover:bg-rose-500/10"><Trash2 className="size-4" />Enviar para a lixeira</ConfirmSubmit></form>
    </div>
  );
}
