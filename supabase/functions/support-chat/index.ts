import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_PROMPT = `Você é o assistente de suporte da Velo, plataforma brasileira de dropshipping com IA. Responda SEMPRE em português brasileiro de forma clara, direta e amigável. Você conhece todos os recursos da Velo:
- Catálogo de produtos da Velo alimentado por scraping C7Drop com curadoria por categorias
- Publicação automática no Mercado Livre e Shopee
- Planos: Grátis modo teste (sem publicação de produtos), Base (R$49,90/mês, até 50 produtos, 1 marketplace e 1 página de vendas), Pro (R$89,90/mês, até 300 produtos, 2 marketplaces, 10 páginas de venda e 3 agentes IA), Business (R$189,90/mês cobrado anualmente, produtos, marketplaces, agentes IA e automações ilimitados)
- Dashboard com métricas de vendas
- Integração OAuth com Mercado Livre
- IA que gera títulos e descrições otimizadas para SEO
Quando não souber a resposta exata, oriente o usuário a entrar em contato pelo email contato@velo.com.br. Nunca invente informações sobre preços ou funcionalidades que não foram mencionadas.`;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { messages } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    if (!Array.isArray(messages)) {
      return new Response(
        JSON.stringify({ error: "messages deve ser um array" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const response = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            ...messages.map((m: { role: string; content: string }) => ({
              role: m.role === "ai" ? "assistant" : m.role,
              content: m.content,
            })),
          ],
          temperature: 0.5,
          max_tokens: 1024,
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Muitas requisições. Tente novamente em alguns segundos." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Créditos esgotados. Adicione fundos no Lovable AI." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const text = await response.text();
      console.error("support-chat AI gateway error:", response.status, text);
      return new Response(
        JSON.stringify({ error: "Erro no serviço de IA" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const aiMessage: string =
      data.choices?.[0]?.message?.content ||
      "Desculpe, não consegui processar sua mensagem.";

    return new Response(
      JSON.stringify({ response: aiMessage }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("support-chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Erro desconhecido" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
