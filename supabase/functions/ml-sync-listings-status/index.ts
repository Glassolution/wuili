// ml-sync-listings-status
// -----------------------
// Rede de segurança: percorre user_publications (exceto archived_duplicate),
// agrupa por user_id, lê em lote (_shared/mlAnunciosEmLote.ts, 20 por chamada) pra
// pegar o status atual no Mercado Livre e atualiza a linha quando o status
// divergir. Roda a cada 6h via pg_cron.
// Anúncio marcado como publicado sem Mercado Envios (sem_mercado_envios_em): quando o
// ML passa a mostrar me2, a marca e a notificação somem. Nunca cria aviso novo.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { anuncioSemMercadoEnvios, CODIGO_SEM_MERCADO_ENVIOS } from "../_shared/mercadoEnvios.ts";
import { isDeadRefreshError, markRefreshTokenDead } from "../_shared/mlSellerToken.ts";
import { avisoDasMudancas, ORIGEM_STATUS, type Mudanca } from "../_shared/avisoStatusAnuncios.ts";
import { lerAnunciosEmLote } from "../_shared/mlAnunciosEmLote.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Pub = { id: string; user_id: string; ml_item_id: string; status: string; title: string | null; sem_mercado_envios_em?: string | null };

/**
 * Um aviso por vendedor a cada 24 h, resumido quando há mais de uma mudança: depois de um tempo sem
 * ler o ML, as mudanças acumuladas aparecem espalhadas por várias rodadas.
 */
// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo motivo
async function avisarMudancas(supabase: any, userId: string, mudancas: Mudanca[]) {
  const aviso = avisoDasMudancas(mudancas);
  if (!aviso) return;
  const { data: recente, error: erroBusca } = await supabase.from("notifications").select("id")
    .eq("user_id", userId).eq("metadata->>origem", ORIGEM_STATUS)
    .gte("created_at", new Date(Date.now() - 86_400_000).toISOString()).limit(1);
  if (erroBusca || recente?.length) return;
  const { error } = await supabase.from("notifications").insert({ user_id: userId, action_url: "/dashboard/publicacoes", ...aviso });
  if (error) console.warn("[ml-sync-listings-status] falha ao criar notificacao:", error.message);
}

async function getFreshToken(
  supabase: ReturnType<typeof createClient>,
  userId: string,
): Promise<string | null> {
  const { data: integ } = await supabase
    .from("user_integrations")
    .select("access_token, refresh_token, expires_at, refresh_failed_at")
    .eq("user_id", userId)
    .eq("platform", "mercadolivre")
    // Reconexões antigas deixaram contas com duas linhas: vale a mais recente.
    .order("expires_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!integ?.access_token) return null;

  const expiresAt = integ.expires_at ? new Date(integ.expires_at as string) : new Date(0);
  if (expiresAt > new Date(Date.now() + 60_000)) return integ.access_token as string;

  // Token morto (refresh impossível) ou sem refresh_token: não insiste.
  if (integ.refresh_failed_at || !integ.refresh_token) return null;

  const rr = await fetch("https://api.mercadolibre.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: Deno.env.get("ML_CLIENT_ID")!,
      client_secret: Deno.env.get("ML_CLIENT_SECRET")!,
      refresh_token: integ.refresh_token as string,
    }),
  });
  const rd = await rr.json().catch(() => ({}));
  if (!rr.ok || !rd.access_token) {
    if (isDeadRefreshError(rr.status, rd)) {
      await markRefreshTokenDead(userId, `listings-status refresh ${rr.status}`);
    }
    return null;
  }

  await supabase
    .from("user_integrations")
    .update({
      access_token: rd.access_token,
      refresh_token: rd.refresh_token ?? integ.refresh_token,
      expires_at: new Date(Date.now() + (rd.expires_in ?? 21600) * 1000).toISOString(),
      refresh_failed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("platform", "mercadolivre");

  return rd.access_token as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  try {
    const COLUNAS = "id, user_id, ml_item_id, status, title, sem_mercado_envios_em";
    const { data: rows, error } = await supabase
      .from("user_publications")
      .select(COLUNAS)
      .neq("status", "archived_duplicate")
      .not("ml_item_id", "is", null);
    // Leitura própria: a de cima vem cortada no limite de linhas do banco.
    const { data: semEnvio } = await supabase
      .from("user_publications")
      .select(COLUNAS)
      .not("sem_mercado_envios_em", "is", null)
      .not("ml_item_id", "is", null)
      .order("sem_mercado_envios_em", { ascending: false });

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const pubs = [...new Map([...(semEnvio ?? []), ...(rows ?? [])].map((p) => [p.id, p])).values()] as Pub[];
    const byUser = new Map<string, Pub[]>();
    for (const p of pubs) {
      if (!byUser.has(p.user_id)) byUser.set(p.user_id, []);
      byUser.get(p.user_id)!.push(p);
    }

    let checked = 0;
    let updated = 0;
    let userErrors = 0;
    let enviosAtivados = 0;
    let semResposta = 0;
    const falhasHttp: number[] = [];
    const perUser: Record<string, { checked: number; updated: number; error?: string }> = {};

    for (const [userId, list] of byUser.entries()) {
      const token = await getFreshToken(supabase, userId);
      if (!token) {
        userErrors++;
        perUser[userId] = { checked: 0, updated: 0, error: "no_valid_token" };
        continue;
      }

      let uChecked = 0;
      let uUpdated = 0;
      const byId = new Map(list.map((p) => [p.ml_item_id, p]));

      const mudancas: Mudanca[] = [];
      const leitura = await lerAnunciosEmLote({
        ids: list.map((p) => p.ml_item_id), token, campos: ["status", "shipping"], buscar: fetch, origem: "ml-sync-listings-status",
      });
      falhasHttp.push(...leitura.falhasHttp);
      semResposta += byId.size - leitura.anuncios.size;

      for (const [itemId, corpo] of leitura.anuncios) {
        const remote = typeof corpo.status === "string" ? corpo.status.trim() : "";
        const local = byId.get(itemId);
        if (!local || !remote) { semResposta++; continue; }
        uChecked++;
        try {
          const shipping = corpo.shipping as Record<string, unknown> | undefined;
          if (local.sem_mercado_envios_em && shipping?.mode && !anuncioSemMercadoEnvios(shipping)) {
            await supabase.from("user_publications").update({ sem_mercado_envios_em: null }).eq("id", local.id);
            await supabase.from("notifications").delete().eq("user_id", local.user_id)
              .eq("metadata->>code", CODIGO_SEM_MERCADO_ENVIOS).eq("metadata->>ml_item_id", local.ml_item_id);
            enviosAtivados++;
          }
          if (remote !== local.status) {
            const { error: upErr } = await supabase
              .from("user_publications")
              .update({ status: remote, updated_at: new Date().toISOString() })
              .eq("id", local.id);
            if (!upErr) {
              uUpdated++;
              mudancas.push({ id: local.id, ml_item_id: local.ml_item_id, title: local.title, antes: local.status, agora: remote });
            }
          }
        } catch (e) {
          console.error("[ml-sync] item error:", (e as Error).message);
        }
      }
      await avisarMudancas(supabase, userId, mudancas);

      checked += uChecked;
      updated += uUpdated;
      perUser[userId] = { checked: uChecked, updated: uUpdated };
    }

    return new Response(
      JSON.stringify(
        {
          summary: {
            users: byUser.size,
            publications: pubs.length,
            checked,
            updated,
            userErrors,
            enviosAtivados,
            semResposta,
            falhasHttp: [...new Set(falhasHttp)],
          },
          perUser,
          ranAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("[ml-sync-listings-status] fatal:", (e as Error).message);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
