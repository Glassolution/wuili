import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const CONTA_VELO_AUTORIZADA = "704d64f4-bdd8-4046-962e-0a7b732cd2ec";

const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

/** Função temporária: cria um usuário oficial e remove a conexão usada para isso. */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);
  const parsed = z.object({}).strict().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Pedido inválido" }, 400);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autorizado" }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "Configuração indisponível" }, 503);

  const auth = createClient(url, anonKey);
  const { data: claims, error: authError } = await auth.auth.getClaims(authHeader.slice(7));
  if (authError || claims?.claims?.sub !== CONTA_VELO_AUTORIZADA) return json({ error: "Não autorizado" }, 403);

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: integracao, error: leituraError } = await db.from("user_integrations")
    .select("access_token").eq("user_id", CONTA_VELO_AUTORIZADA).eq("platform", "mercadolivre").maybeSingle();
  if (leituraError || !integracao?.access_token) return json({ error: "A conexão autorizada não está disponível" }, 409);

  let statusMl = 0;
  let respostaMl: Record<string, unknown> = {};
  let falhaDeRede = false;
  try {
    const resposta = await fetch("https://api.mercadolibre.com/users/test_user", {
      method: "POST",
      headers: { Authorization: `Bearer ${integracao.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ site_id: "MLB" }),
    });
    statusMl = resposta.status;
    respostaMl = await resposta.json().catch(() => ({})) as Record<string, unknown>;
  } catch {
    falhaDeRede = true;
  }

  // A conta real não permanece conectada à conta Velo de teste.
  const { error: desconexaoError } = await db.from("user_integrations").delete()
    .eq("user_id", CONTA_VELO_AUTORIZADA).eq("platform", "mercadolivre");
  const desconectada = !desconexaoError;

  if (falhaDeRede || statusMl < 200 || statusMl >= 300) {
    return json({
      error: "O Mercado Livre não criou o usuário de teste",
      status_ml: statusMl || null,
      detalhe: typeof respostaMl.message === "string" ? respostaMl.message.slice(0, 200) : null,
      desconectada,
    }, 502);
  }

  const id = respostaMl.id;
  const nickname = respostaMl.nickname;
  const password = respostaMl.password;
  if (typeof id !== "number" || typeof nickname !== "string" || typeof password !== "string") {
    return json({ error: "A resposta do Mercado Livre veio incompleta", desconectada }, 502);
  }
  return json({ id, nickname, password, desconectada });
});
