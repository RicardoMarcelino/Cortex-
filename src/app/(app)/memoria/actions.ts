"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/(app)/actions";
import { currentUser } from "@/server/session-user";
import * as N from "@/server/domain/memory/notes";
import { TYPE_LABEL, type MemType } from "@/lib/memory/detect";

const TYPES = Object.keys(TYPE_LABEL) as [MemType, ...MemType[]];
const refresh = () => revalidatePath("/", "layout");
const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const tagsOf = (f: FormData) => str(f, "tags").split(/[,\n]/).map((t) => t.trim()).filter(Boolean);

async function run(fn: () => Promise<string>): Promise<FormState> {
  try { return { ok: true, message: await fn(), at: Date.now() }; }
  catch (e) {
    if (e instanceof N.MemoryError) return { ok: false, error: e.message, at: Date.now() };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Dados inválidos.", at: Date.now() };
    console.error("[cortex] memória", e);
    return { ok: false, error: "Não foi possível guardar agora. Tente novamente.", at: Date.now() };
  }
}

export async function captureAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => {
    const { userId } = await currentUser();
    const n = await N.capture(userId, str(f, "text"), { voice: f.get("voice") === "1", projectId: str(f, "projectId") || null });
    refresh();
    return `Guardado como ${TYPE_LABEL[n.type as MemType]} na caixa de entrada.`;
  });
}

function noteInput(f: FormData): N.NoteInput {
  const d = z.object({ type: z.enum(TYPES), title: z.string().trim().min(1, "Dê um título.").max(200), content: z.string().max(400_000) })
    .parse({ type: f.get("type") ?? "NOTE", title: str(f, "title"), content: str(f, "content") });
  return { ...d, url: str(f, "url").trim() || null, language: str(f, "language").trim() || null, sourceRef: str(f, "sourceRef").trim() || null, projectId: str(f, "projectId") || null, tags: tagsOf(f), isPinned: f.get("pinned") === "on", inInbox: f.get("inbox") === "on" };
}

export async function createNoteAction(_: FormState, f: FormData): Promise<FormState> {
  let id = "";
  const r = await run(async () => { const { userId } = await currentUser(); id = (await N.createNote(userId, noteInput(f))).id; refresh(); return "Nota criada."; });
  if (r.ok) redirect(`/memoria/${id}`);
  return r;
}

export async function updateNoteAction(_: FormState, f: FormData): Promise<FormState> {
  return run(async () => { const { userId } = await currentUser(); await N.updateNote(userId, str(f, "id"), noteInput(f)); refresh(); return "Nota salva."; });
}

export async function uploadAction(_: FormState, f: FormData): Promise<FormState> {
  let id = "";
  const r = await run(async () => {
    const { userId } = await currentUser();
    const file = f.get("file");
    if (!(file instanceof File) || file.size === 0) throw new N.MemoryError("Escolha um arquivo.");
    id = (await N.uploadFile(userId, { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }, str(f, "projectId") || null)).id;
    refresh();
    return "Arquivo guardado.";
  });
  if (r.ok) redirect(`/memoria/${id}`);
  return r;
}

export async function organizeAction(f: FormData) {
  const { userId } = await currentUser();
  const t = z.enum(TYPES).safeParse(f.get("type"));
  if (t.success) await N.organize(userId, str(f, "id"), t.data, tagsOf(f)).catch(() => undefined);
  refresh();
}

export async function pinAction(f: FormData) { const { userId } = await currentUser(); await N.togglePin(userId, str(f, "id")).catch(() => undefined); refresh(); }

export async function trashNoteAction(f: FormData) {
  const { userId } = await currentUser();
  await N.trashNote(userId, str(f, "id")).catch(() => undefined);
  refresh();
  redirect("/memoria");
}

export async function indexPendingAction(): Promise<FormState> {
  return run(async () => { const { userId } = await currentUser(); const r = await N.indexPending(userId); refresh(); return `${r.ok} nota(s) preparadas${r.failed ? `, ${r.failed} com falha` : ""}${r.remaining ? `, faltam ${r.remaining}` : ""}.`; });
}
