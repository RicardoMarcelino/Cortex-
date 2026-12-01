import { AlarmClock, Bell, BellRing, CalendarClock, CreditCard, FileBarChart, Flag, ListTodo, Receipt, Settings2, Target, TriangleAlert } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { listNotifications, prefsMap, scanUser, deliverPending } from "@/server/domain/notifications/notifications";
import { pushConfigured, vapidPublicKey } from "@/server/domain/notifications/push";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton, inputCls, labelCls } from "@/components/forms/action-form";
import { EmptyState } from "@/components/finance/ui";
import { PushToggle } from "@/components/notifications/push-toggle";
import { NotificationItem } from "@/components/notifications/item";
import { MarkAllRead } from "@/components/notifications/mark-all";
import { NOTIFICATION_TYPES, TYPE_META, type NotificationTypeName } from "@/lib/notifications/meta";
import { dayOf } from "@/lib/tz";
import { savePrefsAction, sendTestAction } from "./actions";

export const metadata = { title: "Avisos" };
export const dynamic = "force-dynamic";

const ICON: Record<NotificationTypeName, typeof Bell> = {
  BILL_DUE: Receipt, BILL_OVERDUE: TriangleAlert, INVOICE_DUE: CreditCard, EVENT_REMINDER: AlarmClock, TASK_OVERDUE: ListTodo,
  PROJECT_DEADLINE: Flag, GOAL_REACHED: Target, DAILY_BRIEFING: CalendarClock, WEEKLY_FINANCE_REVIEW: FileBarChart, SYSTEM: Bell,
};

export default async function Avisos() {
  const { userId, timezone, today } = await currentUser();
  // abrir a tela é um pedido explícito: olha tudo de novo agora (o sino olha no máximo a cada 5 min)
  try { await scanUser(userId); await deliverPending(new Date(), undefined, userId); } catch (e) { console.error("[cortex] avisos", e); }
  const [items, prefs, user, devices] = await Promise.all([
    listNotifications(userId), prefsMap(userId),
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { briefingTime: true, quietStart: true, quietEnd: true } }),
    db.pushSubscription.count({ where: { userId } }),
  ]);
  const unread = items.filter((n) => !n.readAt).length;
  const groups = [
    { label: "Hoje", list: items.filter((n) => dayOf(n.scheduledFor, timezone) === today) },
    { label: "Antes", list: items.filter((n) => dayOf(n.scheduledFor, timezone) !== today) },
  ].filter((g) => g.list.length);

  return (
    <div className="space-y-5">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Módulo G</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Avisos</h1>
        <p className="mt-1 text-sm text-slate-400">Contas vencendo, lembretes da agenda, tarefas atrasadas, metas e o resumo do dia. Aqui e no celular.</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Card title={unread ? `${unread} não lido(s)` : "Caixa de avisos"} icon={<Bell className="size-4" />}
          action={unread ? <MarkAllRead /> : undefined}>
          {groups.length === 0 ? (
            <EmptyState>Nenhum aviso por enquanto. Quando uma conta estiver para vencer, um lembrete chegar ou o resumo do dia ficar pronto, ele aparece aqui.</EmptyState>
          ) : (
            <div className="space-y-5">
              {groups.map((g) => (
                <section key={g.label}>
                  <h3 className="mb-2 font-mono text-[10px] uppercase tracking-[0.25em] text-slate-500">{g.label}</h3>
                  <ul className="space-y-2">
                    {g.list.map((n) => {
                      const Icon = ICON[n.type as NotificationTypeName] ?? Bell;
                      return <NotificationItem key={n.id} id={n.id} title={n.title} body={n.body} link={n.link} unread={!n.readAt} when={n.scheduledFor.toISOString()} icon={<Icon className="size-4" />} typeLabel={TYPE_META[n.type as NotificationTypeName]?.label ?? ""} />;
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card title="No celular" icon={<BellRing className="size-4" />}>
            <PushToggle vapidKey={pushConfigured() ? vapidPublicKey() : null} devices={devices} />
            {devices > 0 && pushConfigured() && (
              <ActionForm action={sendTestAction} className="mt-3">
                <SubmitButton size="sm" variant="ghost" pendingText="Enviando...">Enviar aviso de teste</SubmitButton>
              </ActionForm>
            )}
          </Card>

          <Card title="Preferências" icon={<Settings2 className="size-4" />}>
            <ActionForm action={savePrefsAction} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label htmlFor="briefingTime" className={labelCls}>Resumo do dia às</label>
                  <input id="briefingTime" name="briefingTime" type="time" required defaultValue={user.briefingTime} className={inputCls} />
                </div>
                <div>
                  <label htmlFor="quietStart" className={labelCls}>Silêncio das</label>
                  <input id="quietStart" name="quietStart" type="time" defaultValue={user.quietStart ?? ""} className={inputCls} />
                </div>
                <div>
                  <label htmlFor="quietEnd" className={labelCls}>até</label>
                  <input id="quietEnd" name="quietEnd" type="time" defaultValue={user.quietEnd ?? ""} className={inputCls} />
                </div>
                <p className="col-span-2 -mt-1 text-xs text-slate-500">No silêncio, nada toca no celular (menos lembretes da agenda). Os avisos esperam e chegam juntos depois.</p>
              </div>
              <table className="w-full text-sm">
                <thead><tr className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-slate-500"><th className="pb-2 font-normal">Aviso</th><th className="w-16 px-1 pb-2 text-center font-normal">Avisar</th><th className="w-16 px-1 pb-2 text-center font-normal">Celular</th></tr></thead>
                <tbody>
                  {NOTIFICATION_TYPES.map((t) => (
                    <tr key={t} className="border-t border-line align-top">
                      <td className="py-2 pr-2"><span className="text-slate-200">{TYPE_META[t].label}</span><span className="block text-xs text-slate-500">{TYPE_META[t].hint}</span></td>
                      <td className="py-2 text-center"><input type="checkbox" name={`on_${t}`} defaultChecked={prefs[t].on} aria-label={`Avisar: ${TYPE_META[t].label}`} className="size-4 accent-cyan-400" /></td>
                      <td className="py-2 text-center"><input type="checkbox" name={`push_${t}`} defaultChecked={prefs[t].push} aria-label={`No celular: ${TYPE_META[t].label}`} className="size-4 accent-cyan-400" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <SubmitButton>Salvar preferências</SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </div>
    </div>
  );
}
