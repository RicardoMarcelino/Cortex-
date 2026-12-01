import Link from "next/link";
import { CalendarClock, FileBarChart, FilePlus2 } from "lucide-react";
import { currentUser } from "@/server/session-user";
import { listReports, REPORT_KINDS, KIND_LABEL, type ReportKind } from "@/server/domain/reports/reports";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton, inputCls, labelCls } from "@/components/forms/action-form";
import { EmptyState, Tag } from "@/components/finance/ui";
import { generateReportAction } from "./actions";

export const metadata = { title: "Relatórios" };
export const dynamic = "force-dynamic";

export default async function Relatorios() {
  const { userId, today } = await currentUser();
  const reports = await listReports(userId);
  return (
    <div className="space-y-5">
      <header>
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-neon/80">Módulo H</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Relatórios</h1>
        <p className="mt-1 text-sm text-slate-400">Resumo do dia, revisão da semana, finanças e projetos do mês. Os números vêm direto dos seus registros.</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <Card title="Gerar agora" icon={<FilePlus2 className="size-4" />}>
          <ActionForm action={generateReportAction} className="space-y-3">
            <fieldset className="space-y-2">
              <legend className={labelCls}>Tipo</legend>
              {REPORT_KINDS.map((k, i) => (
                <label key={k.kind} className="flex cursor-pointer gap-3 rounded-xl border border-line p-3 has-[:checked]:border-neon/40 has-[:checked]:bg-neon/[0.05]">
                  <input type="radio" name="kind" value={k.kind} defaultChecked={i === 0} className="mt-1 accent-cyan-400" />
                  <span><span className="block text-sm text-white">{k.label}</span><span className="block text-xs text-slate-500">{k.hint}</span></span>
                </label>
              ))}
            </fieldset>
            <div>
              <label htmlFor="day" className={labelCls}>Período (escolha um dia dele)</label>
              <input id="day" name="day" type="date" max={today} defaultValue={today} required className={inputCls} />
              <p className="mt-1 text-xs text-slate-500">Semana: de segunda a domingo do dia escolhido. Mês: o mês inteiro do dia escolhido.</p>
            </div>
            <SubmitButton pendingText="Calculando...">Gerar relatório</SubmitButton>
          </ActionForm>
        </Card>

        <Card title="Seus relatórios" icon={<FileBarChart className="size-4" />}>
          {reports.length === 0 ? (
            <EmptyState>Nenhum relatório ainda. Gere o primeiro ao lado. O resumo do dia, a revisão de segunda-feira e o fechamento do mês também são feitos sozinhos, no horário escolhido em Avisos.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {reports.map((r) => (
                <li key={r.id}>
                  <Link href={`/relatorios/${r.id}`} className="flex items-center gap-3 py-3 hover:text-white">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-neon/10 text-neon">{r.trigger === "SCHEDULED" ? <CalendarClock className="size-4" /> : <FileBarChart className="size-4" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-100">{r.title}</span>
                      <span className="text-xs text-slate-500">{KIND_LABEL[r.type as ReportKind] ?? r.type} · {r.trigger === "SCHEDULED" ? "automático" : "gerado por você"}</span>
                    </span>
                    {r.status === "READY" ? <Tag tone="green">Pronto</Tag> : r.status === "FAILED" ? <Tag tone="red">Falhou</Tag> : <Tag tone="amber">Calculando</Tag>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
