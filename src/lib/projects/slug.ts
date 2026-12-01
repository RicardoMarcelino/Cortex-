/** Endereço amigável do projeto: "Novas Empresas & Ideias" → "novas-empresas-ideias". */
export function slugify(name: string): string {
  const s = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");
  return s || "projeto";
}

/** Primeiro endereço livre: nome, nome-2, nome-3... */
export function uniqueSlug(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) { const s = `${base}-${i}`; if (!taken.has(s)) return s; }
  return `${base}-${Date.now().toString(36)}`;
}
