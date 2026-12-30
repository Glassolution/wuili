import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { readAccessPlan } from "./subscriptionAccess.ts";

import { type PanelClient } from "./panelAccessPlan.ts";
export { readPanelPlan, type PanelClient } from "./panelAccessPlan.ts";
const PAID = new Set(["base", "go", "pro", "plus", "business"]);
const ROLES = ["admin", "moderator", "influencer"];
export const PLANO_NECESSARIO = { error: "Escolha um plano para usar a Velo.", code: "PLANO_NECESSARIO" };
const response = (body: unknown, status: number) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

/** For legacy panel endpoints that had no authentication at their entry point. */
export async function autenticarPainel(req: Request): Promise<{ client: PanelClient; userId: string } | Response> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return response({ error: "Não autenticado." }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return response({ error: "Serviço indisponível. Tente novamente em instantes." }, 503);
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return response({ error: "Não autenticado." }, 401);
  const access = await exigirPlano(client, data.user.id);
  return access ?? { client, userId: data.user.id };
}

/** Only call with a service client and the user ID already verified by getUser. */
export async function exigirPlano(client: PanelClient | null, verifiedUserId: string): Promise<Response | null> {
  try {
    if (!client || !verifiedUserId) throw new Error("access_unavailable");
    const rpc = await client.rpc("usuario_tem_plano", { p_user: verifiedUserId });
    if (rpc.error || typeof rpc.data !== "boolean") throw new Error("access_read_failed");
    if (rpc.data) return null;
    if (PAID.has(String(await readAccessPlan(client, verifiedUserId)).toLowerCase())) return null;
    const roles = await client.from("user_roles").select("role").eq("user_id", verifiedUserId).in("role", ROLES);
    if (roles.error) throw new Error("roles_read_failed");
    if (roles.data?.some((row: { role: string }) => ROLES.includes(row.role))) return null;
    return response(PLANO_NECESSARIO, 402);
  } catch {
    return response({ error: "Não foi possível conferir seu plano. Tente novamente em instantes.", code: "PLANO_INDISPONIVEL" }, 503);
  }
}

