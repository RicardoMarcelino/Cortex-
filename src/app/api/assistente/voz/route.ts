import { generateSpeech } from "ai";
import { z } from "zod";
import { auth } from "@/auth";
import { speechEnabled, speechModel } from "@/server/ai/models";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({ text: z.string().min(1).max(1200) });

/**
 * Voz do Cortex (OpenAI). Sem OPENAI_API_KEY responde 404 e o navegador fala com a própria voz.
 * O texto vem da resposta que você acabou de receber; nada fica guardado.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Não autorizado", { status: 401 });
  if (!speechEnabled()) return new Response("Voz do servidor desligada", { status: 404 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response("Texto inválido", { status: 400 });
  try {
    const r = await generateSpeech({
      model: speechModel(), text: parsed.data.text, voice: process.env.CORTEX_TTS_VOICE || "nova",
      instructions: "Fale em português do Brasil, tom calmo, claro e amigável.", outputFormat: "mp3", abortSignal: req.signal,
    });
    return new Response(Buffer.from(r.audio.uint8Array), { headers: { "content-type": r.audio.mediaType || "audio/mpeg", "cache-control": "private, no-store" } });
  } catch (e) {
    console.error("[cortex] falha na voz", e);
    return new Response("Falha na voz", { status: 502 });
  }
}
