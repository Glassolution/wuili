// avaliacoes-ml
// -------------
// Lê as avaliações reais dos anúncios ligados a produtos do catálogo (29/12/2026).
// Cron a cada 10 min: um lote por rodada, um anúncio por vez (mlFetch espaça as chamadas),
// cada anúncio no máximo uma vez a cada 20 h. A média por produto é refeita 1x por dia no
// banco (catalogo_avaliacoes_recalcular, 0117). Só leitura no Mercado Livre.
//
// Usa o token já válido do vendedor e NUNCA renova: ver avaliacoes_ml_fila na 0117.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { mlFetch } from "../_shared/mlClient.ts";
import { type ItemDaFila, lerFila } from "../_shared/avaliacoesMl.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;
const ORCAMENTO_MS = 95_000;
const LOTE = 250;

async function autorizado(req: Request, supa: Supa): Promise<boolean> {
  const segredo = (req.headers.get("x-cron-secret") ?? "").trim();
  if (segredo) {
    const { data } = await supa.from("cron_tokens").select("token").eq("name", "avaliacoes-ml").maybeSingle();
    if (data?.token && data.token === segredo) return true;
  }
  try {
    if (Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null) return true;
  } catch { /* sem segredo de cron configurado */ }
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const { data } = await supa.auth.getUser(token);
  if (!data?.user?.id) return false;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: data.user.id });
  return isAdmin === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const inicio = Date.now();
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  if (!(await autorizado(req, supa))) return json({ error: "Acesso restrito" }, 403);
  try {
    const { data, error } = await supa.rpc("avaliacoes_ml_fila", { p_limite: LOTE });
    if (error) throw new Error(`avaliacoes_ml_fila: ${error.message}`);
    const fila = (data ?? []) as ItemDaFila[];
    const donos = [...new Set(fila.map((f) => f.user_id))];
    const tokens = new Map<string, string>();
    for (let i = 0; i < donos.length; i += 100) {
      const { data: contas, error: erroContas } = await supa.from("user_integrations").select("user_id,access_token,expires_at")
        .eq("platform", "mercadolivre").in("user_id", donos.slice(i, i + 100));
      if (erroContas) throw new Error(`user_integrations: ${erroContas.message}`);
      for (const c of (contas ?? []) as Array<{ user_id: string; access_token: string | null; expires_at: string | null }>) {
        if (c.access_token && c.expires_at && Date.parse(c.expires_at) > inicio + ORCAMENTO_MS) tokens.set(c.user_id, c.access_token);
      }
    }
    const resumo = await lerFila(fila, {
      token: (u) => tokens.get(u) ?? null,
      buscar: async (url, token) => {
        try {
          const res = await mlFetch(url, { headers: { Authorization: `Bearer ${token}` } });
          return { status: res.status, corpo: await res.json().catch(() => null) };
        } catch {
          return { status: 0, corpo: null };
        }
      },
      salvar: async (l) => {
        const { error: e } = await supa.from("ml_avaliacoes_itens").upsert(l, { onConflict: "ml_item_id" });
        if (e) throw new Error(`ml_avaliacoes_itens: ${e.message}`);
      },
      agora: () => Date.now(),
      prazo: inicio + ORCAMENTO_MS,
    });
    console.log("[avaliacoes-ml]", JSON.stringify(resumo));
    return json({ ok: true, ...resumo });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[avaliacoes-ml] erro:", msg);
    return json({ ok: false, error: msg }, 500);
  }
});
