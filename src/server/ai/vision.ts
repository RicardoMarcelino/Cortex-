import "server-only";
import { generateText } from "ai";
import { aiEnabled, chatModel } from "./models";

/**
 * Lê uma imagem guardada na Memória (print, foto de quadro, comprovante) e devolve o texto visível
 * e uma descrição curta, para a imagem entrar na busca. Sem chave de IA, devolve vazio.
 */
export async function readImage(bytes: Uint8Array, mediaType: string): Promise<string> {
  if (!aiEnabled() || process.env.CORTEX_AI_PROVIDER === "fake") return "";
  try {
    const r = await generateText({
      model: chatModel(),
      maxOutputTokens: 800,
      messages: [{ role: "user", content: [
        { type: "text", text: "Transcreva fielmente todo o texto visível nesta imagem (em português, mantendo números e datas). Depois, em uma linha começando com 'Descrição:', diga em poucas palavras o que a imagem mostra. Não invente nada que não esteja na imagem." },
        { type: "file", data: bytes, mediaType },
      ] }],
    });
    return r.text.trim().slice(0, 20_000);
  } catch (e) {
    console.error("[cortex] falha ao ler imagem", e);
    return "";
  }
}
