/**
 * ml-orders-webhook
 * -----------------
 * Receives ML order notifications (topic: orders_v2).
 * Flow:
 *   1. Parse ML notification → extract orderId + mlUserId
 *   2. Enqueue it in ml_webhook_queue (same path as ml-orders-webhook-v2): the processor
 *      checks if the sale is from Velo before storing anything.
 *
 * Register this URL in ML via ml-setup-webhook.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { enqueue } from "../_shared/mlWebhookQueue.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-signature, x-request-id",
};

function ok(body: unknown = { ok: true }) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function err(message: string, status = 500) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function notificationForPublicationStatus(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "paused" || normalized === "inactive" || normalized === "under_review") {
    return { type: "product_paused", title: "Produto pausado", verb: "foi pausado" };
  }
  if (normalized === "active" || normalized === "published") {
    return { type: "product_activated", title: "Produto ativado", verb: "voltou a ficar ativo" };
  }
  return null;
}

async function notifyUser(
  // deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  client: any,
  row: {
    user_id: string;
    type: string;
    title: string;
    message: string;
    action_url?: string;
    metadata?: Record<string, unknown>;
  },
) {
  const { error } = await client.from("notifications").insert({
    user_id: row.user_id,
    type: row.type,
    title: row.title,
    message: row.message,
    action_url: row.action_url ?? null,
    metadata: row.metadata ?? {},
  });
  if (error) console.warn("[ml-orders-webhook] falha ao criar notificacao:", error.message);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl    = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  // Hybrid deployment: DB may live on a different project than the functions
  const dbUrl = Deno.env.get("DB_URL") ?? supabaseUrl;
  const dbKey = Deno.env.get("DB_SERVICE_ROLE_KEY") ?? serviceRoleKey;
  const adminClient    = createClient(dbUrl, dbKey);

  try {
    const body = await req.json().catch(() => null);
    if (!body) return ok(); // ignore malformed payloads

    console.log("[ml-orders-webhook] received:", JSON.stringify(body).substring(0, 400));

    // ML sends topic as "orders_v2"/"orders" or "items"
    const topic: string = body.topic ?? body.type ?? "";

    // ── Roteamento: mudança de status de item ───────────────────────────────
    if (topic.includes("item")) {
      try {
        const resource: string = body.resource ?? "";
        // resource formato: "/items/MLBxxxx"
        const mlItemId =
          resource.replace(/^\/items\//, "").trim() ||
          String(body.data?.id ?? body.id ?? "");
        const mlUserId = String(body.user_id ?? "");

        if (!mlItemId) {
          console.warn("[ml-orders-webhook][items] sem ml_item_id, ignorando");
          return ok();
        }

        // Descobrir dono do item via user_publications
        const { data: pubRow } = await adminClient
          .from("user_publications")
          .select("id, user_id, status, title")
          .eq("ml_item_id", mlItemId)
          .maybeSingle();

        if (!pubRow) {
          console.warn("[ml-orders-webhook][items] publicação não encontrada:", mlItemId);
          return ok();
        }

        // Pegar token válido do usuário
        const { data: integ } = await adminClient
          .from("user_integrations")
          .select("access_token, refresh_token, expires_at")
          .eq("user_id", pubRow.user_id)
          .eq("platform", "mercadolivre")
          .maybeSingle();

        if (!integ?.access_token) {
          console.warn("[ml-orders-webhook][items] sem token para user:", pubRow.user_id);
          return ok();
        }

        let token = integ.access_token as string;
        const expiresAt = integ.expires_at ? new Date(integ.expires_at as string) : new Date(0);
        if (expiresAt <= new Date(Date.now() + 60_000)) {
          const rr = await fetch("https://api.mercadolibre.com/oauth/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              grant_type: "refresh_token",
              client_id: Deno.env.get("ML_CLIENT_ID")!,
              client_secret: Deno.env.get("ML_CLIENT_SECRET")!,
              refresh_token: (integ.refresh_token as string) ?? "",
            }),
          });
          const rd = await rr.json().catch(() => ({}));
          if (rd.access_token) {
            token = rd.access_token;
            await adminClient
              .from("user_integrations")
              .update({
                access_token: rd.access_token,
                refresh_token: rd.refresh_token ?? integ.refresh_token,
                expires_at: new Date(Date.now() + (rd.expires_in ?? 21600) * 1000).toISOString(),
                updated_at: new Date().toISOString(),
              })
              .eq("user_id", pubRow.user_id)
              .eq("platform", "mercadolivre");
          }
        }

        const itemRes = await fetch(
          `https://api.mercadolibre.com/items/${mlItemId}?attributes=id,status`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (!itemRes.ok) {
          console.warn("[ml-orders-webhook][items] GET item falhou:", itemRes.status);
          return ok();
        }
        const cur = await itemRes.json();
        const newStatus = String(cur?.status ?? "").trim();

        if (newStatus && newStatus !== pubRow.status && pubRow.status !== "archived_duplicate") {
          const { error: updateError } = await adminClient
            .from("user_publications")
            .update({ status: newStatus, updated_at: new Date().toISOString() })
            .eq("id", pubRow.id);
          const notification = !updateError ? notificationForPublicationStatus(newStatus) : null;
          if (updateError) {
            console.warn("[ml-orders-webhook][items] falha ao atualizar publicacao:", updateError.message);
          } else if (notification) {
            const productTitle = String(pubRow.title || mlItemId).trim();
            await notifyUser(adminClient, {
              user_id: pubRow.user_id,
              type: notification.type,
              title: notification.title,
              message: `${productTitle} ${notification.verb}.`,
              action_url: "/dashboard/publicacoes",
              metadata: {
                publication_id: pubRow.id,
                ml_item_id: mlItemId,
                previous_status: pubRow.status,
                current_status: newStatus,
              },
            });
          }
          console.log(
            `[ml-orders-webhook][items] ${mlItemId}: ${pubRow.status} -> ${newStatus}`,
          );
        }
        return ok({ topic: "items", ml_item_id: mlItemId, new_status: newStatus });
      } catch (e) {
        console.error("[ml-orders-webhook][items] erro:", (e as Error).message);
        return ok(); // sempre 200 pro ML não retentar infinitamente
      }
    }

    if (!topic.includes("order")) {
      return ok(); // silently acknowledge other topics
    }

    // resource is "/orders/123456789"
    const resource: string = body.resource ?? "";
    const mlOrderId = resource.replace(/^\/orders\//, "").trim();
    const mlUserId  = String(body.user_id ?? "");

    if (!mlOrderId || !mlUserId) {
      console.warn("[ml-orders-webhook] missing orderId or userId, skipping");
      return ok();
    }

    // Uma porta só: a venda entra pela mesma fila do ml-orders-webhook-v2, que confere se é da
    // Velo antes de guardar qualquer coisa e tenta de novo quando o ML não responde.
    const fila = await enqueue(adminClient, body, "ml-orders-webhook");
    if (!fila.queued) {
      console.error("[ml-orders-webhook] falha ao enfileirar:", fila.error);
      return err("Fila indisponível");
    }
    return ok({ queued: true });

  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[ml-orders-webhook] unhandled error:", message);
    // Always return 200 to avoid ML retrying forever
    return ok({ error: message });
  }
});
