import { exigirPlano } from "../_shared/exigirPlano.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return json({ error: "Nao autorizado" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  // .trim(): espaço/quebra de linha colada junto do secret gera uma URL
  // invalida no ML e a pagina de autorizacao responde "pagina nao existe".
  const clientId = Deno.env.get("ML_CLIENT_ID")?.trim();
  const redirectUri = Deno.env.get("ML_REDIRECT_URI")?.trim();

  if (!supabaseUrl || !anonKey || !serviceRoleKey || !clientId || !redirectUri) {
    return json({ error: "Configuracao do servidor incompleta" }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();

  if (userError || !userData.user) {
    return json({ error: "Token invalido" }, 401);
  }

  const dbUrl = Deno.env.get("DB_URL") ?? supabaseUrl;
  const dbKey = Deno.env.get("DB_SERVICE_ROLE_KEY") ?? serviceRoleKey;
  const adminClient = createClient(dbUrl, dbKey);
  const acesso = await exigirPlano(adminClient, userData.user.id);
  if (acesso) return acesso;
  const state = crypto.randomUUID();
  // 60 min: no celular o usuário costuma parar no meio do fluxo do ML
  // (login, completar cadastro, código por SMS). Com 10 min o state expirava
  // antes do callback e a conexão falhava sem motivo aparente.
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const { error: stateError } = await adminClient.from("ml_oauth_states").insert({
    state,
    user_id: userData.user.id,
    expires_at: expiresAt,
  });

  if (stateError) {
    console.error("[ml-connect] state insert error:", stateError.message);
    return json({ error: "Nao foi possivel iniciar a conexao" }, 500);
  }

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
  });

  const authUrl = `https://auth.mercadolivre.com.br/authorization?${params}`;
  console.log("[ml-connect] authUrl gerada:", JSON.stringify({
    user_id: userData.user.id,
    client_id: clientId,
    redirect_uri: redirectUri,
    auth_url: authUrl,
  }));
  return json({ authUrl, auth_url: authUrl, url: authUrl });
});
