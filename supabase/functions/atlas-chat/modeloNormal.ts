import { streamChatCompletion, type GeminiChatMessage } from "npm:@lovable.dev/ai-gateway@0.4.1";
import type {} from "./_gateway/models.d.ts";

/** Same existing light/robust routing, using the gateway's resolved retired aliases. */
export async function responderModeloNormal(mensagens: GeminiChatMessage[], robusto: boolean) {
  const payload = { messages: mensagens, temperature: 0.35, max_tokens: 1100 };
  const stream = robusto
    ? await streamChatCompletion({ ...payload, model: "google/gemini-3.8-flash" })
    : await streamChatCompletion({ ...payload, model: "google/gemini-3.1-flash-lite" });
  let texto = "";
  let usage: unknown = null;
  for await (const evento of stream) {
    if (evento.usage) usage = evento.usage;
    texto += evento.choices?.[0]?.delta?.content ?? "";
  }
  return { texto, usage };
}