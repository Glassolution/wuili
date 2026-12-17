import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { recordRefundedIdentity } from "../_shared/refundIdentity.ts";
import { refundCharge, ValidaPayError } from "../_shared/validapay.ts";

import { requestProviderCancellation } from "../_shared/providerCancellation.ts";
import { syncPaidProfile } from "../_shared/subscriptionLifecycle.ts";
import { PRAZO_DEVOLUCAO, REFUNDABLE_SUBSCRIPTION_STATUSES } from "../_shared/refundPolicy.ts";
import { adminCourtesyRefund } from "../_shared/adminCourtesyRefund.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autorizado" }, 401);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData } = await userClient.auth.getClaims(token);
    const callerId = claimsData?.claims?.sub as string | undefined;
    if (!callerId) return json({ error: "Token inválido" }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const { data: roleRow } = await admin
      .from("user_roles").select("role").eq("user_id", callerId).eq("role", "admin").maybeSingle();
    if (!roleRow) {
      console.error("admin-refund-action: caller sem papel admin", callerId);
      return json({ error: "Acesso restrito a administradores" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    if (body.action === "approve" && body.courtesy === true) {
      return json(await adminCourtesyRefund(admin, body));
    }
    let { refund_id } = body as { refund_id?: string | null };
    const { action, user_id, reason, reason_details } = body as {
      action?: string;
      user_id?: string | null;
      reason?: string | null;
      reason_details?: string | null;
    };
    if (!["approve", "reject", "respond", "note"].includes(String(action))) {
      return json({ error: "action (approve|reject|respond|note) obrigatório" }, 400);
    }
    // Resposta ao cliente (aparece na notificação e no artigo da Central de Ajuda).
    const rawMessage = (body as { message?: unknown }).message;
    const message = typeof rawMessage === "string" ? rawMessage.trim().slice(0, 4000) : "";

    // Mensagem ao cliente ou anotação interna, sem mudar o status do pedido.
    if (action === "respond" || action === "note") {
      if (!refund_id) return json({ error: "refund_id obrigatório" }, 400);
      if (!message) return json({ error: "Escreva a mensagem." }, 400);
      const { data: target } = await admin.from("refund_requests").select("id, user_id").eq("id", refund_id).maybeSingle();
      if (!target) return json({ error: "Reembolso não encontrado" }, 404);
      const isResponse = action === "respond";
      const { error: eventError } = await admin.from("refund_request_events").insert({
        refund_request_id: target.id,
        kind: isResponse ? "response" : "note",
        message,
        actor_id: callerId,
        actor_role: "admin",
        visible_to_customer: isResponse,
      });
      if (eventError) return json({ error: eventError.message }, 500);
      if (isResponse) {
        await admin.from("refund_requests")
          .update({ admin_response: message, updated_at: new Date().toISOString() })
          .eq("id", target.id);
        await admin.from("notifications").insert({
          user_id: target.user_id,
          title: "Resposta sobre o seu pedido de reembolso",
          message,
          type: "refund",
        });
      }
      return json({ success: true });
    }

    if (!refund_id && action === "approve" && user_id) {
      const directUserId = String(user_id).trim();
      const REJECTED_STATUSES = ["rejected", "denied", "cancelled", "canceled"];
      const { data: previousRequests } = await admin
        .from("refund_requests")
        .select("*")
        .eq("user_id", directUserId)
        .order("requested_at", { ascending: false })
        .limit(20);
      const previous = previousRequests ?? [];
      const pending = previous.find((row) => String(row.status ?? "").toLowerCase() === "pending");
      const blocking = previous.find((row) => {
        const status = String(row.status ?? "").toLowerCase();
        return status !== "pending" && !REJECTED_STATUSES.includes(status);
      });

      if (blocking) {
        console.error("admin-refund-action: reembolso bloqueado", { directUserId, status: blocking.status });
        return json(
          {
            error: `Este cliente já possui um reembolso ${String(blocking.status).toLowerCase() === "processed" ? "concluído" : "em processo"} (solicitado em ${new Date(blocking.requested_at ?? blocking.created_at).toLocaleDateString("pt-BR")}). Não é possível reembolsar novamente.`,
          },
          409,
        );
      }

      if (pending) {
        refund_id = pending.id;
      } else {
        const { data: subscription } = await admin
          .from("subscriptions")
          .select("*")
          .eq("user_id", directUserId)
          .in("status", REFUNDABLE_SUBSCRIPTION_STATUSES)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!subscription) {
          console.error("admin-refund-action: sem assinatura ativa", directUserId);
          return json({ error: "Nenhuma assinatura ativa encontrada para este cliente." }, 404);
        }

        const now = new Date().toISOString();
        const { data: created, error: createErr } = await admin
          .from("refund_requests")
          .insert({
            user_id: directUserId,
            subscription_id: subscription.id,
            payment_id: subscription.mp_payment_id,
            charge_id: subscription.validapay_charge_id,
            reason: reason || "Reembolso direto pelo suporte",
            reason_details:
              reason_details ||
              "Reembolso direto aprovado pelo suporte administrativo após confirmação manual.",
            status: "pending",
            refund_amount: Number(subscription.amount ?? 0),
            requested_at: now,
            automated: true,
            refund_kind: "admin_direct",
            source: "admin",
          })
          .select("*")
          .single();
        if (createErr) return json({ error: createErr.message }, 500);
        refund_id = created.id;
      }
    }

    if (!refund_id) {
      return json({ error: "refund_id ou user_id são obrigatórios para aprovar reembolso" }, 400);
    }

    const { data: refund } = await admin.from("refund_requests").select("*").eq("id", refund_id).maybeSingle();
    if (!refund) return json({ error: "Reembolso não encontrado" }, 404);
    if (refund.status !== "pending") return json({ error: "Pedido já processado" }, 400);

    if (action === "reject") {
      if (!message) return json({ error: "Explique ao cliente o motivo da recusa." }, 400);
      await admin.from("refund_requests").update({
        status: "rejected",
        admin_response: message,
        reviewed_by: callerId,
        reviewed_at: new Date().toISOString(),
        processed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", refund_id);
      await logResponse(admin, refund_id, callerId, message);
      // A renovação foi cancelada no pedido; o acesso segue até o fim do período pago.
      await admin.from("notifications").insert({
        user_id: refund.user_id,
        title: "Reembolso recusado",
        message: `Após análise, seu pedido de reembolso foi recusado. Você mantém o acesso até o fim do período já pago. ${message}`,
        type: "refund",
      });
      return json({ success: true, message: "Reembolso recusado." });
    }

    // approve
    const { data: sub } = await admin.from("subscriptions").select("*").eq("id", refund.subscription_id).maybeSingle();
    const isSandboxRefund =
      String(sub?.provider ?? "").toLowerCase() === "sandbox" ||
      String(sub?.payment_method ?? "").toLowerCase() === "sandbox" ||
      String(sub?.validapay_charge_id ?? "").startsWith("sandbox_");
    let providerCancelled = true;
    if (sub && !isSandboxRefund) {
      const { error: cancelError } = await admin.from("subscriptions").update({
        cancel_at_period_end: true, cancelled_at: sub.cancelled_at ?? new Date().toISOString(),
        cancellation_reason: sub.cancellation_reason ?? "Reembolso aprovado", updated_at: new Date().toISOString(),
      }).eq("id", sub.id);
      if (cancelError) throw new Error(`refund_cancel_save:${cancelError.message}`);
      providerCancelled = await requestProviderCancellation(admin, sub, "Reembolso aprovado");
    }
    let providerResponse: Record<string, unknown> | null = null;
    let refundOk = true;
    let refundProcessing = false;

    if (isSandboxRefund) {
      providerResponse = { provider: "sandbox", success: true, message: "Reembolso sandbox aprovado sem gateway." };
      refundOk = true;
    } else if (sub?.validapay_charge_id) {
      // Estorno de cartão/Pix na ValidaPay (POST /v1/wallet/refunds)
      try {
        const result = await refundCharge(
          sub.validapay_charge_id,
          Number(refund.refund_amount ?? sub.amount),
          "CUSTOMER_REQUEST",
        ) as Record<string, unknown>;
        const st = String(result?.status ?? "").toUpperCase();
        refundProcessing = st === "PROCESSING";
        refundOk = st === "CONFIRMED" || st === "COMPLETED" || st === "SUCCESS" || refundProcessing || result?.success === true;
        providerResponse = { provider: "validapay", ...result };
      } catch (e) {
        const err = e as ValidaPayError;
        refundOk = false;
        providerResponse = { provider: "validapay", error: err.message, details: err.details ?? null };
        console.error("refund_logs", JSON.stringify({ origin: "admin-refund-action", outcome: "error", message: err.message }));
      }
    } else {
      const MP = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN");
      if (MP && sub?.mp_payment_id) {
        const r = await fetch(`https://api.mercadopago.com/v1/payments/${sub.mp_payment_id}/refunds`, {
          method: "POST",
          headers: { Authorization: `Bearer ${MP}`, "Content-Type": "application/json", "X-Idempotency-Key": `refund-${sub.id}-${Date.now()}` },
          body: JSON.stringify({}),
        });
        providerResponse = await r.json();
        refundOk = r.ok;
      }
    }

    await admin.from("refund_requests").update({
      status: refundOk ? "processed" : "rejected",
      reviewed_by: callerId,
      reviewed_at: new Date().toISOString(),
      ...(message && { admin_response: message }),
      provider_response: providerResponse,
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", refund_id);

    if (refundOk && sub) {
      await admin.from("subscriptions").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", sub.id);
      if (!isSandboxRefund) {
        const cooldownUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        await admin.from("profiles").update({ refund_cooldown_until: cooldownUntil }).eq("user_id", refund.user_id);
        await syncPaidProfile(admin, refund.user_id);
        try { await recordRefundedIdentity(admin, refund.user_id); } catch (e) { console.error("recordRefundedIdentity", e); }
      }

      // Derrubar publicações ativas no ML
      if (!isSandboxRefund) try {
        const { data: integ } = await admin.from("user_integrations")
          .select("access_token").eq("user_id", refund.user_id).eq("platform", "mercadolivre").maybeSingle();
        const { data: pubs } = await admin.from("user_publications")
          .select("id, ml_item_id").eq("user_id", refund.user_id).eq("status", "active");
        if (integ?.access_token && pubs?.length) {
          for (const p of pubs) {
            try {
              await fetch(`https://api.mercadolibre.com/items/${p.ml_item_id}`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${integ.access_token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ status: "paused" }),
              });
              await fetch(`https://api.mercadolibre.com/items/${p.ml_item_id}`, {
                method: "PUT",
                headers: { Authorization: `Bearer ${integ.access_token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ status: "closed" }),
              });
            } catch (e) { console.error("ml close", e); }
          }
        }
        await admin.from("user_publications")
          .update({ status: "closed", updated_at: new Date().toISOString() })
          .eq("user_id", refund.user_id).eq("status", "active");
      } catch (e) { console.error("derrubar pubs", e); }
    }

    if (message) await logResponse(admin, refund_id, callerId, message);
    if (!refundOk) {
      await admin.from("refund_request_events").insert({
        refund_request_id: refund_id,
        kind: "note",
        message: "O estorno falhou no meio de pagamento. Veja provider_response.",
        actor_role: "system",
        visible_to_customer: false,
      });
    }

    await admin.from("notifications").insert({
      user_id: refund.user_id,
      title: refundOk ? "Reembolso aprovado" : "Falha ao processar reembolso",
      message: refundOk
        ? `Seu reembolso foi aprovado. ${PRAZO_DEVOLUCAO}${message ? ` ${message}` : ""}`
        : "Não foi possível processar o reembolso. Entre em contato com o suporte.",
      type: "refund",
    });

    // Aviso no chat de suporte exibido como uma resposta normal do assistente.
    if (refundOk) try {
      const { data: tk } = await admin.from("support_tickets")
        .select("id").eq("user_id", refund.user_id)
        .order("updated_at", { ascending: false }).limit(1).maybeSingle();
      if (tk?.id) {
        await admin.from("support_messages").insert({
          ticket_id: tk.id, user_id: refund.user_id, sender: "ai",
          message: `Olá! Seu reembolso foi analisado e aprovado por uma pessoa da nossa equipe. ${PRAZO_DEVOLUCAO} Qualquer dúvida, estamos por aqui.`,
        });
        await admin.from("support_tickets").update({ updated_at: new Date().toISOString() }).eq("id", tk.id);
      }
    } catch (e) { console.error("aviso suporte reembolso", e); }

    return json({ success: refundOk, processing: refundProcessing, provider_cancelled: providerCancelled, providerResponse });
  } catch (err) {
    console.error("admin-refund-action:", err);
    return json({ error: "Erro interno", message: String(err) }, 500);
  }
});

/** Grava a mensagem do admin ao cliente no histórico do pedido. */
// deno-lint-ignore no-explicit-any -- cliente supabase-js sem tipos gerados nas funções
async function logResponse(admin: any, refundId: string, adminId: string, message: string) {
  const { error } = await admin.from("refund_request_events").insert({
    refund_request_id: refundId,
    kind: "response",
    message,
    actor_id: adminId,
    actor_role: "admin",
    visible_to_customer: true,
  });
  if (error) console.error("refund_request_events", error.message);
}
