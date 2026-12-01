import "server-only";
import { chatModelInfo, speechEnabled } from "@/server/ai/models";
import { embeddingsProvider } from "@/server/ai/embeddings";
import { pushConfigured } from "@/server/domain/notifications/push";
import { filesEnabled } from "@/server/domain/memory/files";
import { hasEncryptionKey } from "@/server/crypto";
import { allowedEmails } from "@/auth";

/**
 * Painel "Status do sistema" (Ajustes). Diz apenas se cada recurso está ligado —
 * nunca devolve o valor de uma chave, nem parte dele.
 */
export type StatusItem = { key: string; label: string; ok: boolean; detail: string; fix?: string; critical?: boolean };

export function systemStatus(): StatusItem[] {
  const ai = chatModelInfo();
  const emb = embeddingsProvider();
  const allow = allowedEmails().length;
  const prod = Boolean(process.env.VERCEL);
  const cron = (process.env.CRON_SECRET ?? "").length >= 16;
  const googleLogin = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  return [
    {
      key: "allowlist", label: "Quem pode entrar", ok: allow > 0, critical: prod && allow === 0,
      detail: allow > 0 ? `Só ${allow === 1 ? "o e-mail autorizado" : `os ${allow} e-mails autorizados`} entra${allow === 1 ? "" : "m"}.` : "Qualquer pessoa com e-mail ou conta Google consegue criar uma conta.",
      fix: "CORTEX_ALLOWED_EMAILS=seu@email.com",
    },
    { key: "email", label: "Login por link no e-mail", ok: Boolean(process.env.AUTH_RESEND_KEY && process.env.AUTH_EMAIL_FROM), detail: "Envio pelo Resend.", fix: "AUTH_RESEND_KEY e AUTH_EMAIL_FROM" },
    { key: "google", label: "Login e Agenda do Google", ok: googleLogin, detail: googleLogin ? "Entrar com Google ligado." : "Desligado.", fix: "AUTH_GOOGLE_ID e AUTH_GOOGLE_SECRET" },
    { key: "crypto", label: "Cofre das integrações", ok: hasEncryptionKey(), detail: "Guarda o acesso ao Google criptografado.", fix: "INTEGRATIONS_ENCRYPTION_KEY (openssl rand -base64 32)" },
    { key: "ai", label: "Cortex Assistant (IA)", ok: Boolean(ai && ai.provider !== "fake"), detail: ai ? (ai.provider === "fake" ? "Modo de teste (roteiro)." : `${ai.provider === "anthropic" ? "Anthropic" : "OpenAI"} · ${ai.model}`) : "Sem chave de IA.", fix: "ANTHROPIC_API_KEY ou OPENAI_API_KEY" },
    { key: "voice", label: "Voz do Cortex", ok: speechEnabled(), detail: speechEnabled() ? "Voz natural ligada." : "Usa a voz do próprio aparelho.", fix: "OPENAI_API_KEY" },
    { key: "search", label: "Busca por significado (Memória)", ok: Boolean(emb && emb.id !== "fake"), detail: emb ? (emb.id === "fake" ? "Modo de teste." : emb.model) : "Só busca por palavras.", fix: "OPENAI_API_KEY" },
    { key: "files", label: "Arquivos da Memória", ok: filesEnabled(), detail: process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID ? "Vercel Blob privado." : prod ? "Desligado na nuvem." : "Pasta local (só para testes).", fix: "conectar um Blob privado ao projeto na Vercel (Storage)" },
    { key: "push", label: "Avisos no celular", ok: pushConfigured(), detail: "Notificações mesmo com o app fechado.", fix: "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT" },
    { key: "cron", label: "Rotina automática (a cada 15 min)", ok: cron, detail: "Gera avisos e o resumo do dia sozinho.", fix: "CRON_SECRET (16+ caracteres)" },
  ];
}
