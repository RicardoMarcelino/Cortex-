import Link from "next/link";
import { FileUp, Undo2 } from "lucide-react";
import { db } from "@/server/db";
import { currentUser } from "@/server/session-user";
import { financeOptions } from "@/server/domain/finance/options";
import type { PreviewRow } from "@/server/domain/finance/importer";
import { Card } from "@/components/ui/card";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { ConfirmSubmit } from "@/components/finance/confirm-button";
import { EmptyState, Field, Money, Tag, inputCls } from "@/components/finance/ui";
import { dateBR } from "@/lib/format";
import { importCommitAction, importPreviewAction, revertImportAction } from "../actions";

export const metadata = { title: "Importar extrato" };
export const dynamic = "force-dynamic";

type Preview = { rows: PreviewRow[]; errors: { line: number; message: string }[]; creditCardId: string | null };

export default async function Importar({ searchParams }: { searchParams: Promise<{ lote?: string; ok?: string }> }) {
  const sp = await searchParams;
  const { userId } = await currentUser();
  const options = await financeOptions(userId);
  const batch = sp.lote ? await db.importBatch.findFirst({ where: { id: sp.lote, userId, status: "PREVIEW" } }) : null;
  const history = await db.importBatch.findMany({ where: { userId, status: { in: ["IMPORTED", "REVERTED"] } }, include: { account: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 15 });

  if (batch) {
    const p = batch.preview as unknown as Preview;
    const target = p.creditCardId ? `Cartão ${options.cards.find((c) => c.id === p.creditCardId)?.name ?? ""}` : options.accounts.find((a) => a.id === batch.accountId)?.name ?? "";
    const valid = p.rows.filter((r) => !r.skip);
    const acc = batch.accountId ? await db.financialAccount.findFirst({ where: { id: batch.accountId, userId }, select: { openingDate: true } }) : null;
    const opening = acc ? acc.openingDate.toISOString().slice(0, 10) : null;
    const before = opening ? valid.filter((r) => r.date < opening).length : 0;
    return (
      <Card title={`Conferir importação · ${batch.fileName}`} icon={<FileUp className="size-4" />} action={<Link href="/financas/importar" className="text-xs text-neon">Cancelar</Link>}>
        <p className="mb-4 text-sm text-slate-400">
          Destino: <b className="text-white">{target}</b> · {p.rows.length} linhas lidas · {valid.length} prontas para importar
          {batch.rowsDuplicate > 0 && ` · ${batch.rowsDuplicate} já importadas antes (ignoradas)`}
          {p.errors.length > 0 && ` · ${p.errors.length} linhas com erro`}. Nada foi lançado ainda: confira as categorias e confirme.
        </p>
        {before > 0 && opening && (
          <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">
            {before} linha(s) têm data anterior a {dateBR(opening, { day: "2-digit", month: "2-digit", year: "numeric" })}, dia do saldo inicial desta conta. Elas entram no histórico e no Radar, mas não mudam o saldo, porque ele já inclui esses movimentos.
          </p>
        )}
        <ActionForm action={importCommitAction}>
          <input type="hidden" name="batchId" value={batch.id} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="text-left font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500"><th className="py-2 pr-2">Importar</th><th className="pr-2">Data</th><th className="pr-2">Descrição</th><th className="pr-2 text-right">Valor</th><th className="pl-3">Categoria</th></tr></thead>
              <tbody className="divide-y divide-line">
                {p.rows.map((r) => (
                  <tr key={r.line} className={r.skip ? "opacity-50" : ""}>
                    <td className="py-2 pr-2">
                      <input type="hidden" name="line" value={r.line} />
                      <input type="checkbox" name={`inc-${r.line}`} defaultChecked={!r.skip} disabled={r.duplicate} aria-label={`Importar linha ${r.line}`} className="size-4 accent-cyan-400" />
                    </td>
                    <td className="pr-2 text-xs text-slate-400">{dateBR(r.date)}</td>
                    <td className="max-w-72 truncate pr-2 text-slate-200">{r.description}{r.reason && <span className="ml-2"><Tag tone="amber">{r.reason}</Tag></span>}</td>
                    <td className="pr-2 text-right"><Money value={r.amount} signed={r.type === "INCOME" ? "in" : "out"} /></td>
                    <td className="pl-3">
                      <select name={`cat-${r.line}`} defaultValue={r.categoryId ?? ""} aria-label={`Categoria da linha ${r.line}`} className={`${inputCls} h-8 text-xs`}>
                        <option value="">Sem categoria</option>
                        {options.categories.filter((c) => c.kind === r.type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.errors.length > 0 && (
            <details className="mt-3 text-xs text-slate-400"><summary className="cursor-pointer">Linhas que não consegui ler ({p.errors.length})</summary>
              <ul className="mt-2 space-y-1">{p.errors.slice(0, 30).map((e) => <li key={e.line}>Linha {e.line}: {e.message}</li>)}</ul></details>
          )}
          <div className="mt-4"><SubmitButton pendingText="Importando...">Confirmar importação</SubmitButton></div>
        </ActionForm>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {sp.ok && <p role="status" className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">Importação concluída. Os lançamentos já aparecem em Lançamentos e no Radar.</p>}
      <Card title="Importar extrato (CSV ou OFX)" icon={<FileUp className="size-4" />}>
        {options.accounts.length + options.cards.length === 0 ? <EmptyState>Cadastre uma conta ou cartão antes de importar.</EmptyState> : (
          <ActionForm action={importPreviewAction} className="grid gap-3 sm:grid-cols-3">
            <Field label="Arquivo" htmlFor="file" className="sm:col-span-2">
              <input id="file" name="file" type="file" required accept=".csv,.ofx,.txt,text/csv" className={`${inputCls} h-auto py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-neon/15 file:px-3 file:py-1 file:text-cyan-100`} />
            </Field>
            <Field label="Lançar em" htmlFor="target">
              <select id="target" name="target" required className={inputCls}>
                {options.accounts.length > 0 && <optgroup label="Contas">{options.accounts.map((a) => <option key={a.id} value={`acc:${a.id}`}>{a.name}</option>)}</optgroup>}
                {options.cards.length > 0 && <optgroup label="Fatura de cartão">{options.cards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.name}</option>)}</optgroup>}
              </select>
            </Field>
            <div className="sm:col-span-3"><SubmitButton pendingText="Lendo arquivo...">Ler e pré-visualizar</SubmitButton></div>
          </ActionForm>
        )}
        <ul className="mt-4 space-y-1 text-xs text-slate-500">
          <li>CSV de qualquer banco: reconheço colunas de data, descrição e valor (ou crédito/débito), com vírgula ou ponto e vírgula.</li>
          <li>OFX: o padrão que a maioria dos bancos exporta. Até 2 MB por arquivo.</li>
          <li>O mesmo arquivo ou as mesmas linhas não entram duas vezes. Dá para desfazer uma importação inteira.</li>
        </ul>
      </Card>

      <Card title="Importações anteriores">
        {history.length === 0 ? <EmptyState>Nenhuma importação ainda.</EmptyState> : (
          <ul className="divide-y divide-line">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-200">{h.fileName}</span>
                <span className="text-xs text-slate-500">{h.createdAt.toLocaleDateString("pt-BR")} · {h.account?.name ?? "cartão"} · {h.rowsImported} lançamentos</span>
                {h.status === "REVERTED" ? <Tag>desfeita</Tag> : (
                  <form action={revertImportAction}><input type="hidden" name="id" value={h.id} />
                    <ConfirmSubmit message={`Desfazer a importação de "${h.fileName}"? Os ${h.rowsImported} lançamentos vão para a lixeira.`} className="text-slate-400 hover:text-rose-300"><Undo2 className="size-3.5" />Desfazer</ConfirmSubmit>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
