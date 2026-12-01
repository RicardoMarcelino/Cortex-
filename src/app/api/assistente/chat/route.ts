import { randomBytes } from "node:crypto";
import { convertToModelMessages, createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream, validateUIMessages, type UIMessage } from "ai";
import { z } from "zod";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { todayIn } from "@/lib/tz";
import { displayName, firstName } from "@/lib/names";
import { aiEnabled, chatModel, chatModelInfo } from "@/server/ai/models";
import { buildTools, systemPrompt } from "@/server/ai/tools";
import { loadMessages, ownedConversation, saveMessages, withLiveActions } from "@/server/domain/assistant/conversations";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const newId = () => randomBytes(12).toString("base64url");
const MAX_IMAGE_CHARS = Math.ceil((4 * 1024 * 1024 * 4) / 3) + 100; // ~4 MB em base64

const Body = z.object({
  id: z.string().min(1).max(40),
  message: z.object({
    role: z.literal("user"),
    parts: z.array(z.union([
      z.object({ type: z.literal("text"), text: z.string().max(4000) }),
      z.object({ type: z.literal("file"), mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]), url: z.string().startsWith("data:image/").max(MAX_IMAGE_CHARS), filename: z.string().max(120).optional() }),
    ])).min(1).max(4),
  }),
});

const json = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return json(401, "Entre novamente para conversar com o Cortex.");
  if (!aiEnabled()) return json(503, "A IA ainda não está ligada: falta a chave no servidor (ANTHROPIC_API_KEY ou OPENAI_API_KEY).");

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(400, "Mensagem inválida (texto até 4.000 caracteres; fotos JPG, PNG ou WebP até 4 MB).");
  const { id, message } = parsed.data;
  if (message.parts.filter((p) => p.type === "file").length > 2) return json(400, "Envie no máximo 2 fotos por mensagem.");
  if (!message.parts.some((p) => (p.type === "text" && p.text.trim()) || p.type === "file")) return json(400, "Escreva alguma coisa.");

  const userId = session.user.id;
  const conv = await ownedConversation(userId, id);
  if (!conv) return json(404, "Conversa não encontrada.");

  // limite simples de uso, para proteger custos: 15 mensagens por minuto e 400 por dia
  const [perMinute, perDay] = await Promise.all([
    db.message.count({ where: { userId, role: "USER", createdAt: { gte: new Date(Date.now() - 60_000) } } }),
    db.message.count({ where: { userId, role: "USER", createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
  ]);
  if (perMinute >= 15 || perDay >= 400) return json(429, "Muitas mensagens em pouco tempo. Espere um pouco e tente de novo.");

  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, name: true, email: true } });
  const today = todayIn(user.timezone);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: user.timezone }).format(new Date());
  const tools = buildTools({ userId, timezone: user.timezone, today, conversationId: conv.id });

  const history = (await withLiveActions(userId, await loadMessages(userId, conv.id))).messages;
  // o id da mensagem é do servidor, nunca do navegador
  const incoming = { id: newId(), role: "user", parts: message.parts } as UIMessage;
  const all = [...history, incoming];
  let validated: UIMessage[];
  try {
    validated = await validateUIMessages({ messages: all, tools });
  } catch {
    validated = [incoming]; // histórico antigo incompatível: segue só com a mensagem nova
  }

  const result = streamText({
    model: chatModel(),
    system: systemPrompt({ firstName: firstName(displayName(user.name, user.email)), today, timezone: user.timezone, weekday }),
    messages: await convertToModelMessages(validated.slice(-30), { tools }),
    tools,
    stopWhen: isStepCount(5),
    maxOutputTokens: 1500,
    abortSignal: req.signal,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: validated,
      generateMessageId: newId,
      messageMetadata: ({ part }) => (part.type === "start" ? { model: chatModelInfo()?.model } : undefined),
      onEnd: async ({ messages }) => {
        try { await saveMessages(userId, conv.id, messages); } catch (e) { console.error("[cortex] falha ao salvar conversa", e); }
      },
      onError: (e) => {
        console.error("[cortex] erro da IA", e);
        return "A IA não respondeu agora. Tente de novo em instantes.";
      },
    }),
  });
}
