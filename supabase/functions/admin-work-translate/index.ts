// Traduz uma nota do modo Work (botão "Traduzir" no canto da nota).
// Só admin. Recebe o título e o texto que o próprio admin já está vendo e
// devolve a tradução; não grava nada no banco.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const LANGUAGES: Record<string, string> = {
  pt: "português do Brasil",
  en: "inglês",
  es: "espanhol",
};

const MAX_TITLE = 200;
const MAX_BODY = 50000;

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autorizado" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("DB_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const dbUrl = Deno.env.get("DB_URL") ?? supabaseUrl;
    const gatewayKey = Deno.env.get("LOVABLE_API_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey || !dbUrl || !gatewayKey) {
      return json({ error: "Configuração do servidor incompleta" }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: "Token inválido" }, 401);

    const adminClient = createClient(dbUrl, serviceKey);
    const { data: role, error: roleError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (roleError) {
      console.error("[admin-work-translate] role", roleError);
      return json({ error: "Não deu para conferir o acesso" }, 500);
    }
    if (!role) return json({ error: "Acesso restrito a admins" }, 403);

    const input = (await req.json().catch(() => null)) as { title?: unknown; body?: unknown; target?: unknown } | null;
    const title = typeof input?.title === "string" ? input.title.slice(0, MAX_TITLE) : "";
    const body = typeof input?.body === "string" ? input.body.slice(0, MAX_BODY) : "";
    const target = typeof input?.target === "string" ? input.target : "";
    const language = LANGUAGES[target];
    if (!language) return json({ error: "Idioma não suportado" }, 400);
    if (!title.trim() && !body.trim()) return json({ title, body });

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${gatewayKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              `Você traduz notas internas para ${language}. Responda só com JSON no formato ` +
              `{"title": string, "body": string}. Mantenha quebras de linha, listas, números, links e nomes ` +
              `próprios. Não acrescente, não resuma e não comente. Se um trecho já estiver em ${language}, mantenha.`,
          },
          { role: "user", content: JSON.stringify({ title, body }) },
        ],
      }),
    });

    if (response.status === 429) return json({ error: "Muitas traduções seguidas. Tente de novo em instantes." }, 429);
    if (response.status === 402) return json({ error: "Sem crédito de IA no momento." }, 402);
    if (!response.ok) {
      console.error("[admin-work-translate] gateway", response.status, await response.text());
      return json({ error: "A tradução falhou" }, 502);
    }

    const completion = await response.json();
    const content = completion?.choices?.[0]?.message?.content;
    let parsed: { title?: unknown; body?: unknown } = {};
    try {
      parsed = JSON.parse(typeof content === "string" ? content : "{}");
    } catch {
      return json({ error: "A tradução veio num formato inesperado" }, 502);
    }

    return json({
      title: typeof parsed.title === "string" ? parsed.title : title,
      body: typeof parsed.body === "string" ? parsed.body : body,
    });
  } catch (error) {
    console.error("[admin-work-translate]", error);
    return json({ error: "Erro inesperado" }, 500);
  }
});
