/** Minúsculas e sem acento, preservando o tamanho do texto. */
export function normalize(s: string): string {
  return Array.from(s).map((c) => c.normalize("NFD")[0].toLowerCase()).join("");
}

/** Chave para agrupar lançamentos parecidos ("NETFLIX.COM 12/03" e "Netflix" viram "netflix"). */
export function merchantKey(description: string): string {
  return normalize(description)
    .replace(/\(\d+\/\d+\)/g, " ")          // (3/10)
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ") // datas
    .replace(/\b(parcela|parc)\b.*$/g, " ")
    .replace(/[*#._\-/]+/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/\b(com|br|ltda|me|sa|pagamento|pag|compra|debito|credito|pix|ted|doc)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
