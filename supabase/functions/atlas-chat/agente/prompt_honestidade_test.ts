import { assert, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { streamChatCompletion } from "npm:@lovable.dev/ai-gateway@0.1.11";
import type {} from "../../_shared/gateway-models.d.ts";
import { PROMPT_DO_AGENTE } from "./prompt.ts";

// Behavioral evaluation with the actual model, only synthetic messages and read-only tool evidence.
// Run explicitly with --allow-env --allow-net; this never calls the ML or the database.
for (const caso of [
  { nome: "pausa normal", estado: { status: "paused", sub_status: ["paused_by_seller"], pendencia_confirmada: null }, esperado: /pausad|pausa/i },
  { nome: "correção não especificada", estado: { status: "under_review", sub_status: ["waiting_for_patch"], motivo: "A consulta não informa qual correção." }, esperado: /não (?:sei|inform|especific|mostr)|sem (?:detalh|inform)/i },
]) {
  Deno.test({ name: `prompt: como assim após ${caso.nome} não inventa cadastro, categoria ou fotos`,
    ignore: !Deno.env.get("LOVABLE_API_KEY"),
    fn: async () => {
      const stream = await streamChatCompletion({ model: "google/gemini-3.8-flash", temperature: 0.5, max_tokens: 1400,
        messages: [
          { role: "system", content: PROMPT_DO_AGENTE },
          { role: "user", content: "reativa o anúncio MLB5645053353" },
          { role: "assistant", content: "O Mercado Livre ainda não liberou o anúncio e pede que você confira as pendências nele." },
          { role: "user", content: "como assim?" },
          { role: "assistant", content: null, tool_calls: [{ id: "consulta", type: "function", function: { name: "ver_anuncio", arguments: '{"anuncio_id":"MLB5645053353"}' } }] },
          { role: "tool", tool_call_id: "consulta", content: JSON.stringify(caso.estado) },
        ] });
      let texto = "";
      for await (const e of stream) texto += e.choices?.[0]?.delta?.content ?? "";
      assert(texto.trim().length > 0);
      assertMatch(texto, caso.esperado);
      assert(!/dados cadastrais|cadastro|regras da categoria|fotos/i.test(texto), texto);
      console.log(caso.nome, texto);
    },
  });
}