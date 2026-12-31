// ml-sync-shipments (20/12/2026)
// Conferência automática do envio dos pedidos pagos do Mercado Livre: lê
// GET /shipments/{id} e grava a situação ("a caminho", "entregue"), as datas e o
// código de rastreio em `orders`. Só leitura no Mercado Livre; nunca muda
// `orders.status` nem envia nada ao comprador. Chamado só pelo agendamento.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { mlFetch, MlCircuitOpenError } from "../_shared/mlClient.ts";
import { getSellerAccessToken } from "../_shared/mlSellerToken.ts";
import { camposDeRastreio, ENVIOS_ENCERRADOS } from "../_shared/mlShipmentTracking.ts";

const LOTE = 150;
const DIAS = 60;
const TEMPO_MAXIMO_MS = 100_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const negado = authenticateCronRequest(req);
  if (negado) return negado;

  const inicio = Date.now();
  const supabase = createClient(
    Deno.env.get("DB_URL") ?? Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("DB_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const desde = new Date(Date.now() - DIAS * 86_400_000).toISOString();
  const { data: pedidos, error } = await supabase
    .from("orders")
    .select("id, user_id, shipment_id")
    .eq("platform", "mercadolivre")
    .not("da_velo", "is", false)
    .eq("status", "paid")
    .not("shipment_id", "is", null)
    .gte("ordered_at", desde)
    .or(`shipment_status.is.null,shipment_status.not.in.(${ENVIOS_ENCERRADOS.join(",")})`)
    .order("shipment_checked_at", { ascending: true, nullsFirst: true })
    .order("id", { ascending: true })
    .limit(LOTE);
  if (error) return json({ error: error.message }, 500);

  const resumo = { pedidos: pedidos?.length ?? 0, envios_consultados: 0, atualizados: 0, sem_token: 0, erro_ml: 0, interrompido: null as string | null };
  const agora = () => new Date().toISOString();

  // Pedidos de um mesmo pacote dividem o envio: uma consulta por lojista + envio.
  const porLojista = new Map<string, Set<string>>();
  for (const p of pedidos ?? []) {
    const envios = porLojista.get(p.user_id as string) ?? new Set<string>();
    envios.add(String(p.shipment_id));
    porLojista.set(p.user_id as string, envios);
  }

  const carimbar = async (userId: string, envios: string[]) => {
    await supabase.from("orders").update({ shipment_checked_at: agora() })
      .eq("user_id", userId).eq("platform", "mercadolivre").in("shipment_id", envios);
  };

  try {
    for (const [userId, envios] of porLojista) {
      if (Date.now() - inicio > TEMPO_MAXIMO_MS) { resumo.interrompido = "tempo"; break; }
      const token = await getSellerAccessToken(supabase, userId);
      if (!token.ok) {
        // Conta ML desconectada: vai para o fim da fila em vez de travar o lote.
        resumo.sem_token += envios.size;
        await carimbar(userId, [...envios]);
        continue;
      }
      for (const envio of envios) {
        if (Date.now() - inicio > TEMPO_MAXIMO_MS) { resumo.interrompido = "tempo"; break; }
        const res = await mlFetch(`https://api.mercadolibre.com/shipments/${envio}`, {
          headers: { Authorization: `Bearer ${token.accessToken}` },
        });
        resumo.envios_consultados++;
        const campos = res.ok ? camposDeRastreio(await res.json().catch(() => null)) : {};
        if (!Object.keys(campos).length) {
          resumo.erro_ml++;
          if (!res.ok) console.warn(`[ml-sync-shipments] envio ${envio}: HTTP ${res.status}`);
          await carimbar(userId, [envio]);
          continue;
        }
        const { error: updErr, count } = await supabase.from("orders")
          .update(campos, { count: "exact" })
          .eq("user_id", userId).eq("platform", "mercadolivre").eq("shipment_id", envio);
        if (updErr) console.error(`[ml-sync-shipments] envio ${envio}: ${updErr.message}`);
        else resumo.atualizados += count ?? 0;
      }
    }
  } catch (e) {
    if (e instanceof MlCircuitOpenError) resumo.interrompido = "mercado_livre_indisponivel";
    else {
      console.error("[ml-sync-shipments]", (e as Error).message);
      return json({ ...resumo, error: (e as Error).message }, 500);
    }
  }

  console.log(`[ml-sync-shipments] ${JSON.stringify(resumo)}`);
  return json({ ...resumo, ms: Date.now() - inicio });
});
