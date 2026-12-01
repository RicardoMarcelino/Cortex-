import Link from "next/link";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { writableConnection } from "@/server/domain/agenda/events";
import { newDefaults } from "@/server/domain/agenda/form-defaults";
import { Card } from "@/components/ui/card";
import { EventForm } from "@/components/agenda/event-form";

export const metadata = { title: "Novo evento" };
export const dynamic = "force-dynamic";

export default async function NovoEvento({ searchParams }: { searchParams: Promise<{ d?: string; h?: string }> }) {
  const sp = await searchParams;
  const { userId, today } = await currentUser();
  const date = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : today;
  const [projects, conn] = await Promise.all([db.project.findMany({ where: { userId, deletedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }), writableConnection(userId)]);
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/agenda?d=${date}`} className="text-sm text-neon">← Agenda</Link>
      <Card title="Novo evento" className="mt-3">
        <EventForm defaults={newDefaults(date, sp.h ?? null)} projects={projects} recurring={false} occurrence={null} connected={Boolean(conn)} />
        {conn && <p className="mt-4 text-xs text-slate-500">Será criado também no seu Google Agenda.</p>}
      </Card>
    </div>
  );
}
