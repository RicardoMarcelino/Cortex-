/** Sem acentos e em minúsculas, para comparar palavras. */
export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const STOP = new Set("a o os as um uma uns umas de do da dos das e em no na nos nas por para pra com sem que se ao aos à às é ser foi como mais menos muito pouco meu minha seu sua isso isto esse essa este esta the of and to in is for on with".split(" "));

/** Palavras que contam para busca e comparação. */
export function terms(s: string): string[] {
  return [...new Set(fold(s).split(/[^a-z0-9#+]+/).filter((w) => w.length > 1 && !STOP.has(w)))];
}

/** Divide o texto em trechos de ~900 caracteres, respeitando parágrafos e frases, com sobreposição. */
export function chunkText(text: string, size = 900, overlap = 120): string[] {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return [];
  if (clean.length <= size) return [clean];
  const parts = clean.split(/\n{2,}|(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9"“])/).flatMap((p) => (p.length > size ? p.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? [] : [p]));
  const out: string[] = []; let cur = "";
  for (const p of parts) {
    if (cur && cur.length + p.length + 1 > size) { out.push(cur.trim()); cur = cur.slice(Math.max(0, cur.length - overlap)) + " "; }
    cur += (cur ? " " : "") + p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Títulos citados como [[Título]] dentro do texto. */
export function wikiLinks(text: string): string[] {
  return [...new Set([...text.matchAll(/\[\[([^\[\]\n]{1,200})\]\]/g)].map((m) => m[1].trim()).filter(Boolean))];
}

export type Segment = { t: string; hit: boolean };

/** Trecho curto em volta da primeira palavra encontrada, marcando as palavras da busca (sem HTML). */
export function excerpt(text: string, query: string, max = 220): Segment[] {
  const q = terms(query).filter((w) => !w.startsWith("#"));
  const flat = text.replace(/\s+/g, " ").trim();
  const f = fold(flat);
  let at = -1;
  for (const w of q) { const i = f.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const start = at < 0 ? 0 : Math.max(0, at - 60);
  const slice = (start > 0 ? "… " : "") + flat.slice(start, start + max) + (start + max < flat.length ? " …" : "");
  if (!q.length) return [{ t: slice, hit: false }];
  const re = new RegExp(`(${q.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const fs = fold(slice); const segs: Segment[] = []; let last = 0;
  for (const m of fs.matchAll(re)) { const i = m.index!; if (i > last) segs.push({ t: slice.slice(last, i), hit: false }); segs.push({ t: slice.slice(i, i + m[0].length), hit: true }); last = i + m[0].length; }
  if (last < slice.length) segs.push({ t: slice.slice(last), hit: false });
  return segs;
}

/** Junta listas ordenadas (texto e significado) pela fusão de posições recíprocas (RRF). */
export function fuseRanks(lists: string[][], k = 60): Map<string, number> {
  const score = new Map<string, number>();
  for (const list of lists) list.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1)));
  return score;
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? d / Math.sqrt(na * nb) : 0;
}
