import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Chave de 32 bytes (base64) só no servidor. Sem ela, nenhuma integração pode ser conectada. */
function key() {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY ?? "";
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("INTEGRATIONS_ENCRYPTION_KEY ausente ou inválida (gere com: openssl rand -base64 32).");
  return k;
}

export const hasEncryptionKey = () => { try { key(); return true; } catch { return false; } };

/** AES-256-GCM: "v1.<iv>.<tag>.<dados>" em base64url. */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decrypt(token: string): string {
  const [v, iv, tag, data] = token.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Token cifrado em formato desconhecido.");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
