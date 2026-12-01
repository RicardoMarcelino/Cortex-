/** Nome de exibição: nome do perfil ou parte do e-mail antes do @, com inicial maiúscula. */
export function displayName(name: string | null | undefined, email: string | null | undefined) {
  const raw = (name && name.trim()) || (email ? email.split("@")[0] : "") || "Você";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
export const firstName = (full: string) => full.split(" ")[0];
