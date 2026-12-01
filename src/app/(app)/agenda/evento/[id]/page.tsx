import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { editDefaults } from "@/server/domain/agenda/form-defaults";
import { Card } from "@/components/ui/card";
import { EventForm } from "@/components/agenda/event-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { describeRRule, expandEvent } from "@/lib/agenda/rrule";
import { instantToLocal } from "@/lib/agenda/time";
import { dateBR } from "@/lib/format";
import { deleteEventAction } from "../../actions";

export const metadata = { title: "Evento" };
export const dynamic = "force-dynamic";

const SYNC = { LOCAL_ONLY: "Só no Cortex", SYNCED: "Sincronizado com o Google", PENDING_PUSH: "Aguardando envio ao Google", CONFLICT: "Conflito com o Google" } as const;

export default async function Evento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ o?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { userId } = await currentUser();
  const ev = await db.event.findFirst({ where: { id, userId, deletedAt: null } });
  if (!ev) notFound();
  // ocorrência escolhida: só vale se for mesmo uma ocorrência da série
  const o = Number(sp.o ?? 0);
  const occ = ev.rrule && o ? expandEvent(ev, new Date(o - 1), new Date(o + 1)).find((x) => x.start.getTime() === o)?.start ?? null : null;
  const projects = await db.project.findMany({ where: { userId, deletedAt: null }, select: { id: true, name: true } });
  const parent = ev.recurrenceParentId ? await db.event.findFirst({ where: { id: ev.recurrenceParentId, userId, deletedAt: null }, select: { id: true, title: true } }) : null;
  const day = instantToLocal(occ ?? ev.startAt, ev.timezone).date;
  const back = `v=semana&d=${day}`;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/agenda?${back}`} className="text-sm text-neon">← Agenda</Link>
      <Card title="Editar evento" className="mt-3" action={<span className="text-xs text-slate-500">{SYNC[ev.syncStatus]}{ev.isDemo ? " · demo" : ""}</span>}>
        {ev.rrule && <p className="mb-4 text-sm text-slate-400">{describeRRule(ev.rrule)}{occ ? ` · editando a ocorrência de ${dateBR(day, { weekday: "long", day: "2-digit", month: "long" })}` : ""}</p>}
        {parent && <p className="mb-4 text-sm text-slate-400">Ocorrência separada da série <Link className="text-neon" href={`/agenda/evento/${parent.id}`}>{parent.title}</Link>.</p>}
        <EventForm defaults={editDefaults(ev, occ)} projects={projects} recurring={Boolean(ev.rrule)} occurrence={occ?.getTime() ?? null} connected={Boolean(ev.calendarConnectionId)} />
      </Card>
      <Card title="Excluir" className="mt-4">
        <div className="flex flex-wrap gap-2">
          {ev.rrule && occ && (
            <form action={deleteEventAction}><input type="hidden" name="id" value={ev.id} /><input type="hidden" name="scope" value="this" /><input type="hidden" name="occurrence" value={occ.getTime()} /><input type="hidden" name="back" value={back} />
              <ConfirmSubmit message={`Excluir só a ocorrência de ${dateBR(day)}? As outras continuam.`} className="h-9 border border-rose-400/30 px-3 text-sm text-rose-200 hover:bg-rose-500/10"><Trash2 className="size-4" />Só esta ocorrência</ConfirmSubmit></form>
          )}
          <form action={deleteEventAction}><input type="hidden" name="id" value={ev.id} /><input type="hidden" name="scope" value="series" /><input type="hidden" name="back" value={back} />
            <ConfirmSubmit message={`${ev.rrule ? "Excluir a SÉRIE inteira" : "Excluir este evento"}${ev.calendarConnectionId ? " (também do Google Agenda)" : ""}?`} className="h-9 border border-rose-400/30 px-3 text-sm text-rose-200 hover:bg-rose-500/10"><Trash2 className="size-4" />{ev.rrule ? "Toda a série" : "Excluir evento"}</ConfirmSubmit></form>
        </div>
        {ev.calendarConnectionId && <p className="mt-2 text-xs text-slate-500">A exclusão também é feita no Google Agenda na próxima sincronização (que roda logo em seguida).</p>}
      </Card>
    </div>
  );
}
