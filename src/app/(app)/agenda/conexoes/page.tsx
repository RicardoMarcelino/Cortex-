/* Estes links levam a rotas de API que redirecionam para o Google: precisam de navegação completa, não de <Link>. */
/* eslint-disable @next/next/no-html-link-for-pages */
import Link from "next/link";
import { CalendarCheck2, Link2, ShieldCheck, Unplug } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { googleConfigured } from "@/server/integrations/google";
import { hasEncryptionKey } from "@/server/crypto";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { SyncButton } from "@/components/agenda/sync-button";
import { Tag } from "@/components/finance/ui";
import { startOfDayIn } from "@/lib/tz";
import { disconnectGoogleAction, pushExistingAction, toggleCalendarAction } from "../actions";

export const metadata = { title: "Conexões da agenda" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  config: "O Google ainda não está configurado neste servidor. Veja os passos abaixo.",
  negado: "Você não autorizou o acesso no Google. Nada foi conectado.",
  estado: "A autorização expirou ou não veio deste navegador. Tente conectar de novo.",
  google: "O Google recusou a autorização. Tente de novo.",
  troca: "Não foi possível concluir a conexão com o Google.",
};

export default async function Conexoes({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string; msg?: string; aviso?: string }> }) {
  const sp = await searchParams;
  const { userId, timezone, today } = await currentUser();
  const [integrations, localCount, pending] = await Promise.all([
    db.integration.findMany({ where: { userId, provider: "GOOGLE_CALENDAR" }, include: { calendars: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] } } }),
    db.event.count({ where: { userId, deletedAt: null, calendarConnectionId: null, isDemo: false, OR: [{ startAt: { gte: startOfDayIn(today, timezone) } }, { rrule: { not: null } }] } }),
    db.event.count({ where: { userId, syncStatus: "PENDING_PUSH" } }),
  ]);
  const ready = googleConfigured() && hasEncryptionKey();
  const lastSync = integrations.flatMap((i) => i.calendars.map((c) => c.lastSyncedAt)).filter(Boolean).sort().at(-1) as Date | undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/agenda" className="text-sm text-neon">← Agenda</Link>
      {sp.ok && <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">Google Agenda conectado.{sp.aviso ? " A primeira sincronização teve um problema; tente Sincronizar." : " Seus eventos já foram sincronizados."}</p>}
      {sp.erro && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">{ERRORS[sp.erro] ?? "Algo deu errado."}{sp.msg ? ` (${sp.msg})` : ""}</p>}

      <Card title="Google Agenda" icon={<CalendarCheck2 className="size-4" />}>
        {integrations.length === 0 ? (
          <>
            <p className="text-sm text-slate-300">Sincroniza nos dois sentidos: o que você cria ou muda aqui vai para o Google (com os lembretes, que tocam no celular), e o que muda no Google aparece aqui. A cada 15 minutos o servidor confere sozinho; você também pode sincronizar na hora.</p>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-400">
              <li className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-emerald-300" />Pedimos só duas permissões: ver a lista das suas agendas e ler/gravar eventos. Nada de e-mail, contatos ou arquivos.</li>
              <li className="flex gap-2"><ShieldCheck className="size-4 shrink-0 text-emerald-300" />As chaves de acesso ficam cifradas no servidor e nunca chegam ao navegador. Você pode desconectar quando quiser.</li>
            </ul>
            {ready ? (
              <a href="/api/integracoes/google/conectar" className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-neon px-4 text-sm font-medium text-abyss shadow-neon hover:brightness-110"><Link2 className="size-4" />Conectar Google Agenda</a>
            ) : (
              <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                <p className="font-medium">Falta configurar no servidor (uma vez só):</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-amber-100/90">
                  <li>No Google Cloud, ative a <b>Google Calendar API</b> no mesmo projeto do login com Google.</li>
                  <li>Na credencial OAuth, adicione o endereço de retorno: <code className="break-all">{"<seu domínio>"}/api/integracoes/google/callback</code></li>
                  <li>Na tela de consentimento, inclua os escopos <code>calendar.events</code> e <code>calendar.calendarlist.readonly</code>.</li>
                  <li>No .env: <code>AUTH_GOOGLE_ID</code>, <code>AUTH_GOOGLE_SECRET</code> e <code>INTEGRATIONS_ENCRYPTION_KEY</code> (gere com <code>openssl rand -base64 32</code>). Reinicie o servidor.</li>
                </ol>
              </div>
            )}
          </>
        ) : integrations.map((it) => (
          <div key={it.id} className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-ink">{it.externalAccount}</span>
              <Tag tone={it.status === "active" ? "green" : "red"}>{it.status === "active" ? "conectado" : "precisa reconectar"}</Tag>
              <span className="ml-auto"><SyncButton lastSync={lastSync?.toISOString() ?? null} pending={pending} /></span>
            </div>
            {it.lastError && <p className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">Último problema: {it.lastError}</p>}
            {it.status !== "active" && <a href="/api/integracoes/google/conectar" className="inline-flex h-9 items-center gap-2 rounded-xl border border-neon/40 px-3 text-sm text-ink"><Link2 className="size-4" />Reconectar</a>}
            <div>
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">Agendas desta conta</p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {it.calendars.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                    <span className="flex-1 text-slate-200">{c.name}</span>
                    {c.isPrimary ? <Tag tone="cyan">principal · novos eventos vão para cá</Tag> : (
                      <form action={toggleCalendarAction}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="on" value={c.syncEnabled ? "0" : "1"} />
                        <ConfirmSubmit className={c.syncEnabled ? "border border-emerald-400/30 text-emerald-200" : "border border-line text-slate-400 hover:text-ink"}>{c.syncEnabled ? "Mostrando no Cortex" : "Mostrar no Cortex"}</ConfirmSubmit></form>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            {localCount > 0 && (
              <form action={pushExistingAction} className="rounded-xl border border-line p-3 text-sm text-slate-300">
                <input type="hidden" name="since" value={startOfDayIn(today, timezone).getTime()} />
                Você tem {localCount} evento(s) de hoje em diante que estão só no Cortex.
                <ConfirmSubmit message={`Enviar ${localCount} evento(s) para o seu Google Agenda?`} className="ml-2 border border-neon/40 text-ink hover:bg-neon/10">Enviar para o Google</ConfirmSubmit>
              </form>
            )}
            <form action={disconnectGoogleAction} className="border-t border-line pt-4">
              <input type="hidden" name="id" value={it.id} />
              <ConfirmSubmit message="Desconectar o Google Agenda? O acesso é revogado na sua conta Google. Os eventos continuam aqui como cópia local e nada é apagado do Google." className="border border-rose-400/30 px-3 text-rose-200 hover:bg-rose-500/10"><Unplug className="size-3.5" />Desconectar</ConfirmSubmit>
              <p className="mt-1.5 text-xs text-slate-500">Depois de desconectar, os eventos ficam só no Cortex e param de sincronizar.</p>
            </form>
          </div>
        ))}
      </Card>
      <p className="text-xs text-slate-500">Limites desta versão: séries repetidas criadas no Google aparecem aqui como ocorrências separadas (até 1 ano à frente); para séries criadas no Cortex, a regra fica com o Cortex e um cancelamento de ocorrência feito no Google também é respeitado.</p>
    </div>
  );
}
