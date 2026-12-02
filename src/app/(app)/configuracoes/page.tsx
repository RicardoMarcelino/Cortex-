import { Activity, Download, CheckCircle2, CircleAlert, CircleDashed, Database, LogOut, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { systemStatus } from "@/server/system-status";
import { ClearDemoButton, LoadDemoButton } from "@/components/dashboard/demo-controls";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { currentSessionToken, sessionPublicId } from "@/server/sessions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActionForm, SubmitButton, inputCls, labelCls } from "@/components/forms/action-form";
import { TIMEZONES } from "@/lib/timezones";
import { revokeOtherSessions, revokeSession, signOutAction, updateProfile } from "../actions";

export const metadata = { title: "Ajustes" };
export const dynamic = "force-dynamic";

const fmt = (d: Date, tz: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: tz }).format(d);

export default async function Ajustes() {
  const session = await auth();
  const userId = session!.user.id;
  const [user, sessions, accounts, token, demoCount] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, timezone: true, createdAt: true } }),
    db.session.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, select: { sessionToken: true, createdAt: true, updatedAt: true, expires: true } }),
    db.account.findMany({ where: { userId }, select: { provider: true } }),
    currentSessionToken(),
    db.transaction.count({ where: { userId, isDemo: true } }),
  ]);
  const tz = user.timezone;
  const status = systemStatus();
  const critical = status.filter((i) => i.critical);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-white">Ajustes</h1>
        <p className="mt-1 text-sm text-slate-400">{user.email} · conta criada em {fmt(user.createdAt, tz)}</p>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card title="Perfil">
          <ActionForm action={updateProfile} className="space-y-4">
            <div><label className={labelCls} htmlFor="name">Como o Cortex deve te chamar</label>
              <input id="name" name="name" defaultValue={user.name ?? ""} required minLength={2} maxLength={60} className={inputCls} /></div>
            <div><label className={labelCls} htmlFor="timezone">Fuso horário</label>
              <select id="timezone" name="timezone" defaultValue={tz} className={inputCls}>
                {TIMEZONES.map((t) => <option key={t.id} value={t.id} className="bg-abyss">{t.label}</option>)}
              </select></div>
            <SubmitButton>Salvar perfil</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Formas de login" icon={<ShieldCheck className="size-4" />}>
          <ul className="space-y-2 text-sm">
            {accounts.length === 0 && <li className="text-slate-400">Link por e-mail ({user.email}).</li>}
            {accounts.map((a) => <li key={a.provider} className="text-slate-300">{a.provider === "google" ? "Conta Google" : a.provider === "resend" ? `Link por e-mail (${user.email})` : a.provider}</li>)}
          </ul>
          <form action={signOutAction} className="mt-5"><Button variant="ghost" type="submit"><LogOut />Sair desta sessão</Button></form>
        </Card>

        <Card title="Status do sistema" icon={<Activity className="size-4" />} className="xl:col-span-2">
          {critical.length > 0 && (
            <p role="alert" data-status-alert className="mb-4 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span><strong>Atenção:</strong> {critical.map((c) => c.detail).join(" ")} Defina <code className="font-mono">{critical[0].fix}</code> na Vercel e publique de novo.</span>
            </p>
          )}
          <p className="mb-3 text-xs text-slate-500">Mostra só se cada recurso está ligado. Os valores das chaves ficam no servidor e nunca aparecem aqui.</p>
          <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2" data-system-status>
            {status.map((i) => (
              <li key={i.key} data-status={i.key} data-ok={i.ok ? "1" : "0"} className="flex items-start gap-2.5 border-b border-line py-2.5 text-sm">
                {i.ok ? <CheckCircle2 aria-label="ligado" className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : i.critical ? <CircleAlert aria-label="precisa de atenção" className="mt-0.5 size-4 shrink-0 text-rose-400" /> : <CircleDashed aria-label="desligado" className="mt-0.5 size-4 shrink-0 text-slate-500" />}
                <span className="min-w-0">
                  <span className="block text-slate-200">{i.label}</span>
                  <span className="block text-xs text-slate-500">{i.detail}{!i.ok && i.fix ? <> Para ligar: <code className="font-mono text-slate-400">{i.fix}</code></> : null}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Backup dos seus dados" icon={<Download className="size-4" />}>
          <p className="text-sm text-slate-300">Baixe uma cópia de tudo que é seu: finanças, agenda, projetos, notas, conversas e avisos, num arquivo que abre em qualquer computador.</p>
          <p className="mt-2 text-xs text-slate-500">Não inclui chaves de acesso, nem os arquivos enviados à Memória (esses você baixa na própria nota). Limite de 3 por hora.</p>
          <a href="/api/exportar" download data-export-all className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-neon/40 bg-neon/10 px-4 text-sm text-neon transition hover:bg-neon/20">
            <Download className="size-4" /> Baixar backup completo
          </a>
        </Card>

        <Card title="Dados de demonstração" icon={<Database className="size-4" />} className="xl:col-span-2">
          <p className="mb-4 text-sm text-slate-400">
            Registros fictícios, marcados como <span className="font-mono text-amber-300">[DADOS DE DEMONSTRAÇÃO]</span>, para ver o dashboard funcionando antes dos seus cadastros.
            Limpar apaga só eles; seus dados reais não são tocados.
          </p>
          {demoCount > 0 ? <ClearDemoButton /> : <LoadDemoButton />}
        </Card>

        <Card title="Aparelhos conectados" icon={<MonitorSmartphone className="size-4" />} className="xl:col-span-2">
          <ul className="divide-y divide-line">
            {sessions.map((s) => {
              const isCurrent = s.sessionToken === token;
              return (
                <li key={sessionPublicId(s.sessionToken)} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block text-slate-200">{isCurrent ? "Este aparelho" : "Outro aparelho"}</span>
                    <span className="block text-xs text-slate-500">Entrou em {fmt(s.createdAt, tz)} · último uso {fmt(s.updatedAt, tz)} · expira {fmt(s.expires, tz)}</span>
                  </span>
                  {isCurrent ? <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">atual</span> : (
                    <form action={revokeSession}><input type="hidden" name="sessionId" value={sessionPublicId(s.sessionToken)} />
                      <Button variant="danger" size="sm" type="submit">Encerrar</Button></form>
                  )}
                </li>
              );
            })}
          </ul>
          {sessions.length > 1 && (
            <form action={revokeOtherSessions} className="mt-4"><Button variant="danger" type="submit">Sair de todos os outros aparelhos</Button></form>
          )}
        </Card>
      </div>
    </div>
  );
}
