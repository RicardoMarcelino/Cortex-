import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { fakeChatModel } from "./fake-model";

/**
 * Qual IA conversa com você. As chaves ficam SOMENTE no servidor (.env).
 * CORTEX_CHAT_MODEL = "anthropic:claude-sonnet-5-5" (padrão) ou "openai:gpt-5.5".
 * CORTEX_AI_PROVIDER=fake → SOMENTE para testes: um modelo de roteiro fixo, sem rede.
 */
const DEFAULT_ANTHROPIC = "claude-sonnet-5-5";
const DEFAULT_OPENAI = "gpt-5.5";

export type ChatModelInfo = { provider: "anthropic" | "openai" | "fake"; model: string };

export function chatModelInfo(): ChatModelInfo | null {
  // o roteiro de teste nunca vale na produção da Vercel, mesmo que alguém esqueça a variável lá
  if (process.env.CORTEX_AI_PROVIDER === "fake" && process.env.VERCEL_ENV !== "production") return { provider: "fake", model: "cortex-roteiro-de-teste" };
  const [prov, ...rest] = (process.env.CORTEX_CHAT_MODEL || "").split(":");
  const name = rest.join(":").trim();
  if (prov === "openai" && process.env.OPENAI_API_KEY) return { provider: "openai", model: name || DEFAULT_OPENAI };
  if (prov === "anthropic" && process.env.ANTHROPIC_API_KEY) return { provider: "anthropic", model: name || DEFAULT_ANTHROPIC };
  // sem escolha explícita (ou a chave da escolha não existe): usa a chave que houver
  if (process.env.ANTHROPIC_API_KEY) return { provider: "anthropic", model: prov === "anthropic" && name ? name : DEFAULT_ANTHROPIC };
  if (process.env.OPENAI_API_KEY) return { provider: "openai", model: prov === "openai" && name ? name : DEFAULT_OPENAI };
  return null;
}

export const aiEnabled = () => chatModelInfo() !== null;

export function chatModel(): LanguageModel {
  const info = chatModelInfo();
  if (!info) throw new Error("IA não configurada: preencha ANTHROPIC_API_KEY ou OPENAI_API_KEY no servidor.");
  if (info.provider === "fake") return fakeChatModel();
  if (info.provider === "openai") return createOpenAI({ apiKey: process.env.OPENAI_API_KEY })(info.model);
  return createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY })(info.model);
}

/** Voz do Cortex com qualidade (OpenAI). Sem a chave, o navegador fala com a voz dele. */
export function speechEnabled() {
  return Boolean(process.env.OPENAI_API_KEY) && process.env.CORTEX_AI_PROVIDER !== "fake";
}
export function speechModel() {
  return createOpenAI({ apiKey: process.env.OPENAI_API_KEY }).speech(process.env.CORTEX_TTS_MODEL || "gpt-4o-mini-tts");
}
