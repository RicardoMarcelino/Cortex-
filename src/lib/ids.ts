/** Código de item (nota, relatório, evento...) vindo do endereço: só letras, números, "-" e "_". Qualquer outra coisa nem chega ao banco. */
export const isId = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s);
