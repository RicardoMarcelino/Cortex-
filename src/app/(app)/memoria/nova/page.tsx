import Link from "next/link";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { Card } from "@/components/ui/card";
import { NoteForm } from "@/components/memory/note-form";
import { TYPE_LABEL } from "@/lib/memory/detect";
import { createNoteAction } from "../actions";

export const metadata = { title: "Nova nota" };
export const dynamic = "force-dynamic";

export default async function NovaNota({ searchParams }: { searchParams: Promise<{ tipo?: string; titulo?: string; projeto?: string }> }) {
  const sp = await searchParams;
  const { userId } = await currentUser();
  const projects = await db.project.findMany({ where: { userId, deletedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  const type = sp.tipo && sp.tipo in TYPE_LABEL ? sp.tipo : "NOTE";
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/memoria" className="text-sm text-neon">← Memória</Link>
      <Card title="Nova nota" className="mt-3">
        <NoteForm action={createNoteAction} submit="Criar nota" projects={projects} n={{ type, title: sp.titulo?.slice(0, 200), projectId: projects.some((p) => p.id === sp.projeto) ? sp.projeto : null }} />
      </Card>
    </div>
  );
}
