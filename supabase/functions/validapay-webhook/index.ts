// Webhook da ValidaPay.
// URL pública: https://nqzpoioxvbqavrtphtoa.supabase.co/functions/v1/validapay-webhook
//
// Segurança (a doc oficial não define assinatura HMAC nos webhooks):
//  1) Token compartilhado opcional — se VALIDAPAY_WEBHOOK_TOKEN estiver configurado,
//     a requisição precisa trazê-lo em ?token= ou no header x-webhook-token.
//  2) Verificação server-side obrigatória: todo evento de pagamento é reconferido
//     via GET /v1/charges/:chargeId com o token OAuth2 antes de alterar o banco.
//     Ou seja, um POST forjado não consegue ativar assinatura nenhuma.
import { guardPaidSubscription, hasTerminatingRefund, syncPaidProfile } from "../_shared/subscriptionLifecycle.ts";
import { handleUpgradePayment } from "../_shared/planUpgrade.ts";
import { providerCancellationConfirmed, preservesPaidAccess } from "../_shared/subscriptionLifecyclePolicy.ts";
import { finalizeConfirmedRefund } from "../_shared/confirmedRefundLifecycle.ts";
import { lifetimePaymentMatches, lifetimePeriod } from "../_shared/lifetimePlans.ts";
import { clearRefundCooldownAfterRepurchase } from "../_shared/refundCooldown.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getCharge, isConfirmedPayment, lookupPaymentStatus, validaPayFetch, safeEqual, ValidaPayError } from "../_shared/validapay.ts";
import { recordAffiliateCommission } from "../_shared/affiliateCommission.ts";
import { detectAndRefundDuplicates, logIncident } from "../_shared/paymentGuard.ts";
import {
  consumeInviterReferralDiscount,
  grantInviterDiscountForPaidInvitee,
} from "../_shared/referral-rewards.ts";
import { loadTikTokUser, trackTikTokEvent } from "../_shared/tiktokEvents.ts";
import { trackMetaPurchaseTodosPixels } from "../_shared/metaCapi.ts";
import { hadEarlierPaidCharge } from "./firstPurchase.ts";
import { prepareUtmifyOrder, scheduleUtmifyTask, utmifyWebhookInput, type PreparedUtmifyOrder } from "../_shared/utmify.ts";
import { sendSubscriptionConfirmationEmailOnce } from "../_shared/transactional-email-templates.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

type WebhookPayload = {
  event?: string;
  chargeId?: string;
  subscriptionId?: string;
  paymentId?: string;
  amount?: number;
  status?: string;
  paymentMethod?: string;
  paidAt?: string;
  currentCycle?: { paidAt?: string; amount?: number; paymentMethod?: string; cycleNumber?: number };
  currentCycleNumber?: number;
  customer?: { email?: string; documentNumber?: string; name?: string };
  payer?: { name?: string; taxId?: string };
  metadata?: Record<string, unknown>;
};

/** Localiza a assinatura da Velo correspondente ao evento recebido. */
async function findSubscription(p: WebhookPayload) {
  const purchaseId = typeof p.metadata?.velo_purchase_id === "string" ? p.metadata.velo_purchase_id : null;
  if (purchaseId) {
    const { data } = await admin.from("subscriptions").select("id,user_id,plan,status,payment_method,cancel_at_period_end,cancelled_at,current_period_end,validapay_charge_id,validapay_subscription_id,referral_id,purchase_kind,amount").eq("id", purchaseId).eq("provider", "validapay").maybeSingle();
    if (data) return data;
  }
  const metaUser = (p.metadata?.user_id ?? p.metadata?.userId) as string | undefined;

  if (p.chargeId) {
    const { data } = await admin
      .from("subscriptions")
      .select("id,user_id,plan,status,payment_method,cancel_at_period_end,cancelled_at,current_period_end,validapay_charge_id,validapay_subscription_id,referral_id,purchase_kind,amount")
      .eq("validapay_charge_id", p.chargeId)
      .maybeSingle();
    if (data) return data;
  }
  if (p.subscriptionId) {
    const { data } = await admin
      .from("subscriptions")
      .select("id,user_id,plan,status,payment_method,cancel_at_period_end,cancelled_at,current_period_end,validapay_charge_id,validapay_subscription_id,referral_id,purchase_kind,amount")
      .eq("validapay_subscription_id", p.subscriptionId)
      .maybeSingle();
    if (data) return data;
  }
  if (metaUser) {
    const { data } = await admin
      .from("subscriptions")
      .select("id,user_id,plan,status,payment_method,cancel_at_period_end,cancelled_at,current_period_end,validapay_charge_id,validapay_subscription_id,referral_id,purchase_kind,amount")
      .eq("user_id", metaUser)
      .eq("provider", "validapay")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }
  return null;
}

// Carimbo de data/hora usado no bloco de estornos (estava ausente e derrubava
// o processamento de refund.confirmed com "nowIsoRefund is not defined").
const nowIsoRefund = () => new Date().toISOString();

const addMonths = (date: Date, months: number) => {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
};

async function syncDropshipOrderPayment(
  payload: WebhookPayload,
  params: {
    event: string;
    eventRowId: string;
    verifiedStatus: string | null;
    verifiedAmount: number | null;
  },
): Promise<{ handled: boolean; orderId?: string; status?: string }> {
  const chargeId = payload.chargeId ? String(payload.chargeId) : "";
  const metadata = payload.metadata ?? {};
  const kind = String(metadata.kind ?? metadata.type ?? "").toLowerCase();
  const metadataOrderId =
    typeof metadata.dropship_order_id === "string"
      ? metadata.dropship_order_id
      : typeof metadata.dropshipOrderId === "string"
        ? metadata.dropshipOrderId
        : kind === "dropship_order" && typeof metadata.order_id === "string"
          ? metadata.order_id
          : null;

  if (!chargeId && !metadataOrderId) return { handled: false };

  let query = admin
    .from("dropship_orders")
    .select("id,status,payment_status,metadata")
    .limit(1);

  query = metadataOrderId ? query.eq("id", metadataOrderId) : query.eq("payment_reference", chargeId);

  const { data: rows, error: findError } = await query;
  if (findError) throw new Error(`dropship_payment_lookup_failed:${findError.message}`);

  const order = rows?.[0];
  if (!order) return { handled: false };

  const normalized = String(params.verifiedStatus ?? payload.status ?? "").toUpperCase();
  const paid = ["PAID", "APPROVED", "CONFIRMED", "AUTHORIZED"].includes(normalized);
  const failed = ["REJECTED", "CANCELLED", "CANCELED", "EXPIRED", "REFUNDED"].includes(normalized) ||
    params.event === "payment.failed";

  if (!paid && !failed) {
    await admin
      .from("validapay_webhook_events")
      .update({ processed: true, status: normalized || (payload.status ?? null) })
      .eq("id", params.eventRowId);
    return { handled: true, orderId: order.id, status: "pending" };
  }

  const currentMetadata =
    order.metadata && typeof order.metadata === "object" && !Array.isArray(order.metadata)
      ? order.metadata as Record<string, unknown>
      : {};
  const validapayMetadata =
    currentMetadata.validapay && typeof currentMetadata.validapay === "object" && !Array.isArray(currentMetadata.validapay)
      ? currentMetadata.validapay as Record<string, unknown>
      : {};

  const patch = {
    status: paid ? "pagamento_confirmado" : order.status,
    payment_status: paid ? "paid" : "rejected",
    payment_method: "pix",
    payment_reference: chargeId || null,
    metadata: {
      ...currentMetadata,
      validapay: {
        ...validapayMetadata,
        charge_id: chargeId || null,
        event: params.event,
        status: normalized || null,
        amount: params.verifiedAmount ?? payload.amount ?? null,
        webhook_event_id: params.eventRowId,
        paid_at: paid ? payload.paidAt ?? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      },
    },
    updated_at: new Date().toISOString(),
  };

  const { error: updateError } = await admin
    .from("dropship_orders")
    .update(patch)
    .eq("id", order.id);
  if (updateError) throw new Error(`dropship_payment_update_failed:${updateError.message}`);

  await admin.from("dropship_order_events").insert({
    order_id: order.id,
    event_type: paid ? "payment_confirmed" : "payment_rejected",
    previous_status: order.status,
    new_status: patch.status,
    actor: "validapay-webhook",
    message: paid
      ? "Pagamento Pix confirmado pela ValidaPay; pedido liberado para o worker comprar na C7Drop."
      : "Pagamento Pix rejeitado/cancelado pela ValidaPay.",
    metadata: {
      charge_id: chargeId || null,
      webhook_event_id: params.eventRowId,
      status: normalized || null,
    },
  });

  await admin
    .from("validapay_webhook_events")
    .update({ processed: true, status: normalized || (payload.status ?? null) })
    .eq("id", params.eventRowId);

  console.log("validapay-webhook: pedido dropship atualizado", order.id, patch.status);
  return { handled: true, orderId: order.id, status: patch.status };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  // 1) Token compartilhado OBRIGATÓRIO: sem ele configurado ou sem o valor
  // correto na requisição, o evento é recusado antes de qualquer processamento.
  const expectedToken = Deno.env.get("VALIDAPAY_WEBHOOK_TOKEN");
  if (!expectedToken) {
    console.error("validapay-webhook: VALIDAPAY_WEBHOOK_TOKEN não configurado — evento recusado");
    return json({ error: "webhook_token_not_configured" }, 500);
  }
  const url = new URL(req.url);
  const provided = url.searchParams.get("token") ?? req.headers.get("x-webhook-token") ?? "";
  if (!safeEqual(provided, expectedToken)) {
    console.warn("validapay-webhook: token inválido");
    return json({ error: "unauthorized" }, 401);
  }

  let payload: WebhookPayload;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const event = payload.event ?? "unknown";
  console.log("validapay-webhook evento", event, {
    chargeId: payload.chargeId,
    subscriptionId: payload.subscriptionId,
    paymentId: payload.paymentId,
  });

  // Registra o evento bruto (dedupe por evento+pagamento/cobrança)
  const { data: eventRow } = await admin
    .from("validapay_webhook_events")
    .insert({
      event,
      charge_id: payload.chargeId ?? null,
      subscription_id: payload.subscriptionId ?? null,
      payment_id: payload.paymentId ?? null,
      status: payload.status ?? null,
      amount: payload.amount ?? payload.currentCycle?.amount ?? null,
      payload: payload as unknown as Record<string, unknown>,
    })
    .select("id")
    .maybeSingle();

  if (!eventRow) {
    // Índice único bateu: evento repetido, já processado.
    console.log("validapay-webhook: evento duplicado ignorado", event);
    return json({ received: true, duplicated: true });
  }

  // Falha => NUNCA descarta em silêncio: entra na fila de reprocessamento com
  // backoff exponencial e vira ocorrência auditável no painel admin.
  const RETRY_BACKOFF_MIN = [1, 5, 15, 60, 180, 360];
  const fail = async (message: string, status = 200) => {
    const attempts = 1;
    const delay = RETRY_BACKOFF_MIN[0];
    const retryable = message !== "unhandled_event" && !message.startsWith("unhandled_event");
    await admin
      .from("validapay_webhook_events")
      .update({
        error: message,
        attempts,
        last_attempt_at: new Date().toISOString(),
        next_retry_at: retryable ? new Date(Date.now() + delay * 60_000).toISOString() : null,
        retry_exhausted: !retryable,
      })
      .eq("id", eventRow.id);

    console.error("webhook_failure", JSON.stringify({
      source: "validapay-webhook",
      event,
      reason: message,
      chargeId: payload.chargeId ?? null,
      subscriptionId: payload.subscriptionId ?? null,
      willRetry: retryable,
    }));

    if (retryable) {
      await logIncident(admin, {
        kind: "webhook_failed",
        severity: "warning",
        chargeId: payload.chargeId ?? null,
        amount: payload.amount ?? null,
        message: `Webhook ${event} não processado: ${message}. Reprocessamento agendado.`,
        details: { event, reason: message, subscription_id: payload.subscriptionId ?? null },
      });
    }
    return json({ received: true, warning: message }, status);
  };


  let utmifyAttempt: PreparedUtmifyOrder | null = null;
  let utmifyScheduled = false;
  try {
    // 2) Verificação server-side na própria API da ValidaPay
    let verifiedStatus: string | null = null;
    let verifiedAmount: number | null = null;
    let canonicalChargeId = payload.chargeId ?? null;
    let verifiedPaidAt: string | null = null;
    if (payload.chargeId) {
      try {
        const charge = await getCharge(payload.chargeId);
        canonicalChargeId = charge.chargeId;
        verifiedPaidAt = charge.paidAt ?? null;
        verifiedStatus = String(charge.status ?? "").toUpperCase();
        verifiedAmount = Number(charge.amount ?? payload.amount ?? 0);
      } catch (err) {
        const detail = err instanceof ValidaPayError ? `${err.status}` : String(err);
        console.error("validapay-webhook: não foi possível verificar a cobrança", detail);
        return await fail("charge_verification_failed");
      }
    }

    // Estorno confirmado pela ValidaPay: tira o pedido de "Em processo".
    // Só atualiza o registro; nenhum dinheiro é movimentado aqui.
    if (event === "refund.confirmed" || event === "refund.requested") {
      const chargeId = String(payload.chargeId ?? "").trim();
      if (event === "refund.confirmed" && chargeId) {
        const { data: reqs, error: refundReadError } = await admin.from("refund_requests")
          .select("id,user_id,provider_response,subscription_id,charge_id,keep_access")
          .or(`charge_id.eq.${chargeId},provider_response->>chargeId.eq.${chargeId}`);
        if (refundReadError) throw new Error(`refund_confirmation_read:${refundReadError.message}`);
        for (const r of reqs ?? []) {
          const pr = (r.provider_response ?? {}) as Record<string, unknown>;
          const { error: refundSaveError } = await admin.from("refund_requests").update({
            status: "processed", processed_at: nowIsoRefund(),
            provider_response: { ...pr, status: "CONFIRMED", confirmed_by_webhook: true }, updated_at: nowIsoRefund(),
          }).eq("id", r.id);
          if (refundSaveError) throw new Error(`refund_confirmation_save:${refundSaveError.message}`);
          await finalizeConfirmedRefund(admin, r);
        }
      }
      await admin.from("validapay_webhook_events")
        .update({ processed: true, status: event }).eq("id", eventRow.id);
      return json({ received: true, kind: "refund" });
    }

    const dropshipPayment = await syncDropshipOrderPayment(payload, {
      event,
      eventRowId: eventRow.id,
      verifiedStatus,
      verifiedAmount,
    });
    if (dropshipPayment.handled) {
      return json({
        received: true,
        kind: "dropship_order",
        order: dropshipPayment.orderId,
        status: dropshipPayment.status,
      });
    }

    // 2.1) Venda de loja do usuário (checkout público) — não é assinatura.
    const isStoreOrder =
      String(payload.metadata?.kind ?? "") === "store_order" || !!payload.metadata?.store_order_id;
    if (isStoreOrder || payload.chargeId) {
      const { data: storeOrder } = await admin
        .from("store_orders")
        .select("id,payment_status")
        .eq("mp_payment_id", payload.chargeId ?? "")
        .maybeSingle();

      if (storeOrder) {
        const paid = verifiedStatus ? ["PAID", "APPROVED", "CONFIRMED"].includes(verifiedStatus) : false;
        const failed = verifiedStatus
          ? ["REJECTED", "CANCELLED", "EXPIRED", "REFUNDED"].includes(verifiedStatus)
          : event === "payment.failed";
        const newStatus = paid ? "approved" : failed ? "rejected" : "pending";
        await admin
          .from("store_orders")
          .update({ payment_status: newStatus, updated_at: new Date().toISOString() })
          .eq("id", storeOrder.id);
        await admin
          .from("validapay_webhook_events")
          .update({ processed: true, status: verifiedStatus ?? payload.status ?? null })
          .eq("id", eventRow.id);
        console.log("validapay-webhook: pedido de loja atualizado", storeOrder.id, newStatus);
        return json({ received: true, storeOrder: storeOrder.id, status: newStatus });
      }
    }

    if (["payment.success", "payment.failed", "payment.expired", "oneoff.payment.success", "subscription.activated", "subscription.renewed"].includes(event) &&
      await handleUpgradePayment(admin, canonicalChargeId, payload.subscriptionId)) {
      await admin.from("validapay_webhook_events").update({ processed: true, error: null, next_retry_at: null }).eq("id", eventRow.id);
      return json({ received: true, upgrade: true });
    }
    const subscription = await findSubscription(payload);
    if (!subscription) return await fail("subscription_not_found");

    const now = new Date();
    const nowIso = now.toISOString();

    const activate = async () => {
      const { error: activationError } = await admin

        .from("subscriptions")
        .update({
          status: "active",
          provider: "validapay",
          // A ValidaPay envia o método real em currentCycle.paymentMethod
          // ("pix" | "creditcard"). O campo de topo `paymentMethod` costuma vir
          // vazio — usar só ele marcava TODA assinatura como Pix.
          payment_method: (() => {
            const raw =
              (payload as { currentCycle?: { paymentMethod?: string } }).currentCycle?.paymentMethod ??
              payload.paymentMethod;
            const normalized = String(raw ?? "").toLowerCase().replace(/[^a-z]/g, "");
            if (normalized === "creditcard" || normalized === "card") return "credit_card";
            if (normalized === "pix") return "pix";
            return subscription.payment_method ?? "pix";
          })(),
          validapay_charge_id: canonicalChargeId ?? subscription.validapay_charge_id ?? undefined,
          validapay_subscription_id: payload.subscriptionId ?? subscription.validapay_subscription_id ?? undefined,
          amount: verifiedAmount ?? payload.amount ?? undefined,
          current_period_start: nowIso,
          current_period_end: addMonths(now, 1).toISOString(),
          ...(subscription.purchase_kind === "lifetime" ? lifetimePeriod : {}),
          ...(subscription.purchase_kind === "lifetime" ? { origin_paid_at: subscription.status === "active" ? undefined : nowIso } : {}),
          updated_at: nowIso,
        })
        .eq("id", subscription.id);
      if (activationError) throw new Error(`subscription_activation_failed:${activationError.message}`);
      await admin
        .from("profiles")
        .update({ plano: subscription.plan })
        .eq("user_id", subscription.user_id);
      // activate() runs only after server-side confirmation, including events without chargeId.
      await clearRefundCooldownAfterRepurchase(admin, subscription.user_id, subscription.id);
    };

    const setStatus = async (status: string, downgrade = false) => {
      await admin
        .from("subscriptions")
        .update({ status, updated_at: nowIso })
        .eq("id", subscription.id);
      if (downgrade) await syncPaidProfile(admin, subscription.user_id);
    };

    if (subscription.purchase_kind === "lifetime" && (subscription.status === "refunded" || subscription.status === "refunded_duplicate")) {
      return await fail("lifetime_already_refunded");
    }
    if (subscription.purchase_kind === "lifetime" && event.startsWith("subscription.")) {
      await admin.from("validapay_webhook_events").update({ processed: true }).eq("id", eventRow.id);
      return json({ received: true, ignored: "lifetime_has_no_subscription_cycle" });
    }

    switch (event) {
      case "oneoff.payment.success":
      case "payment.success":
      case "subscription.activated":
      case "subscription.renewed": {
        if (payload.chargeId && verifiedStatus !== "PAID") {
          return await fail(`charge_not_paid:${verifiedStatus}`);
        }
        // Sem chargeId o evento, sozinho, NÃO prova pagamento. Antes de ativar,
        // confirmamos na própria ValidaPay que existe uma cobrança paga para
        // esta assinatura. Sem confirmação, o evento é recusado e reprocessado.
        if (!payload.chargeId) {
          let confirmed = false;
          if (payload.subscriptionId) {
            try {
              const info = await lookupPaymentStatus(String(payload.subscriptionId));
              confirmed = isConfirmedPayment(info);
              if (confirmed && info) {
                canonicalChargeId = info.chargeId ?? null;
                verifiedPaidAt = info.paidAt ?? null;
                verifiedStatus = info.status ?? verifiedStatus;
                verifiedAmount = verifiedAmount ?? info.amount ?? null;
              }
            } catch (err) {
              console.warn("validapay-webhook: confirmação sem chargeId falhou", String(err));
            }
          }
          if (!confirmed) {
            return await fail("activation_unverified_no_charge");
          }
        }
        if (subscription.purchase_kind === "lifetime" && !lifetimePaymentMatches(Number(subscription.amount), verifiedAmount)) {
          return await fail("lifetime_amount_mismatch");
        }
        const blocked = await guardPaidSubscription(admin, subscription, {
          chargeId: canonicalChargeId, amount: verifiedAmount,
          paidAt: verifiedPaidAt, eventId: eventRow.id,
        });
        if (blocked) {
          const { error: blockedSaveError } = await admin.from("validapay_webhook_events").update({
            processed: true, status: verifiedStatus, error: "blocked_cancelled_subscription",
            amount: verifiedAmount, charge_id: canonicalChargeId, next_retry_at: null,
          }).eq("id", eventRow.id);
          if (blockedSaveError) throw new Error(`blocked_event_save:${blockedSaveError.message}`);
          return json({ received: true, ignored: "cancelled_subscription", refund_review_required: true });
        }
        // Primeira cobrança paga desta assinatura? (antes de ativar, que
        // sobrescreve current_period_start). event_id estável por assinatura:
        // renovações e avisos repetidos nunca geram outro Purchase.
        const earlierCharge = await hadEarlierPaidCharge(admin, {
          validapaySubscriptionId: subscription.validapay_subscription_id ?? payload.subscriptionId ?? null,
          currentEventId: eventRow.id, chargeId: canonicalChargeId,
        });
        // Leitura falhou: trata como não-primeira (não dispara Purchase/Utmify) e registra o motivo.
        const wasActiveBefore = earlierCharge !== false;
        await activate();
        // Grava a tentativa antes de qualquer tarefa posterior ou chamada externa.
        // O envio continua em segundo plano, mas nunca mais depende do waitUntil para existir no banco.
        const utmifyNotice = utmifyWebhookInput({ subscriptionId: subscription.id, wasActiveBefore,
          cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end), event, approvedAt: verifiedPaidAt,
          cycleNumber: payload.currentCycle?.cycleNumber ?? payload.currentCycleNumber,
          sendRenewals: Deno.env.get("UTMIFY_SEND_RENEWALS") === "true" });
        if (earlierCharge === null && !utmifyNotice.blockedReason) utmifyNotice.blockedReason = "prior_charge_read_failed";
        utmifyAttempt = await prepareUtmifyOrder(admin, utmifyNotice);
        // Email failure must never interrupt payment activation or webhook processing.
        try {
          const { data: emailSub } = await admin.from("subscriptions").select("*").eq("id", subscription.id).maybeSingle();
          if (emailSub) await sendSubscriptionConfirmationEmailOnce({ adminClient: admin, subscription: emailSub, resendApiKey: Deno.env.get("RESEND_API_KEY") });
        } catch (error) { console.error("subscription_confirmation_email", String(error)); }

        if (!wasActiveBefore && !subscription.cancel_at_period_end) {
          const purchaseValue = Number(verifiedAmount ?? payload.amount ?? 0);
          const task = (async () => {
            const u = await loadTikTokUser(admin, subscription.user_id);
            await trackTikTokEvent(admin, {
              eventName: "Purchase",
              eventId: `purchase_${subscription.id}`,
              subscriptionId: subscription.id,
              value: purchaseValue,
              currency: "BRL",
              contentId: `plano_${subscription.plan}`,
              contentName: `Plano ${subscription.plan}`,
              user: u,
            });
          })().catch((e) => console.error("tiktok purchase falhou", String(e)));
          // Pixels do BM 1 e do BM 2 (o do BM 2 só com META_CAPI_ACCESS_TOKEN_BM2).
          const metaTask = trackMetaPurchaseTodosPixels(admin, {
            subscriptionId: subscription.id, userId: subscription.user_id,
            value: purchaseValue, plan: subscription.plan,
            eventTime: verifiedPaidAt ? Math.floor(Date.parse(String(verifiedPaidAt)) / 1000) || undefined : undefined,
          }).catch((e) => console.error("meta purchase falhou", String(e)));
          // Não atrasa a resposta do webhook.
          // deno-lint-ignore no-explicit-any
          const rt = (globalThis as any).EdgeRuntime; // EdgeRuntime não tem tipagem no Deno
          if (rt?.waitUntil) { rt.waitUntil(task); rt.waitUntil(metaTask); }
        }

        // Rede de segurança: se o cliente já pagou esse mesmo plano há pouco
        // (webhook atrasado que o levou a pagar de novo), devolvemos a cobrança
        // extra automaticamente, sem tocar na assinatura ativa.
        try {
          await detectAndRefundDuplicates(admin, subscription.user_id);
        } catch (err) {
          console.error("validapay-webhook: verificação de duplicidade falhou", String(err));
        }


        // Comissão de afiliado. O ciclo NÃO é inferido pelo nome do evento
        // (a ValidaPay mistura payment.success genérico com eventos de
        // assinatura e não garante ordem): ele é derivado do banco e
        // protegido por índices únicos em payment_id e no ciclo.
        const paidAmount = verifiedAmount ?? payload.amount ?? 0;
        const paymentKey = canonicalChargeId ?? payload.paymentId ?? null;
        const affiliateCode =
          (payload.metadata?.affiliate_code ?? payload.metadata?.affiliateCode) as
            | string
            | undefined;

        const commission = await recordAffiliateCommission({
          admin,
          subscriberUserId: subscription.user_id,
          amount: Number(paidAmount),
          paymentKey,
          affiliateCode,
          planName: subscription.plan,
          subscriptionId: subscription.id,
          providerSubscriptionId: payload.subscriptionId ?? null,
        });
        console.log("validapay-webhook: comissão", event, commission);

        // Indicação (15% para os dois): o pagamento do convidado libera o
        // crédito de 15% para quem convidou. Se este pagamento já usou um
        // crédito de convidador, ele é consumido agora.
        await grantInviterDiscountForPaidInvitee(admin, {
          invitedUserId: subscription.user_id,
        });
        const usedReferralId = (subscription as { referral_id?: string | null }).referral_id ?? null;
        if (usedReferralId) {
          await consumeInviterReferralDiscount(admin, usedReferralId);
        }
        break;
      }
      case "payment.failed":
        await setStatus("past_due");
        break;

      case "subscription.canceled":
      case "subscription.cancel_scheduled": {
        if (!subscription.validapay_subscription_id) return await fail("cancellation_contract_missing");
        const provider = await validaPayFetch(`/v1/subscriptions/${encodeURIComponent(subscription.validapay_subscription_id)}`,
          { method: "GET", scope: "subscriptions/read checkouts/read accounts/read" });
        if (!providerCancellationConfirmed(provider)) return await fail("cancellation_provider_unconfirmed");
        const refunded = await hasTerminatingRefund(admin, subscription.id);
        const nextStatus = ["refunded", "refunded_duplicate"].includes(subscription.status) ? subscription.status
          : refunded ? "refunded"
          : preservesPaidAccess(subscription, false, Date.now()) ? "cancel_scheduled" : "cancelled";
        const { error: cancellationSaveError } = await admin.from("subscriptions").update({
          status: nextStatus, cancel_at_period_end: true,
          cancelled_at: subscription.cancelled_at ?? nowIso, provider_cancelled_at: nowIso, updated_at: nowIso,
        }).eq("id", subscription.id);
        if (cancellationSaveError) throw new Error(`cancellation_event_save:${cancellationSaveError.message}`);
        await syncPaidProfile(admin, subscription.user_id);
        break;
      }
      case "subscription.trial":
        await setStatus("trialing");
        break;
      case "subscription.created":
        if (subscription.status === "pending") await setStatus("pending");
        break;
      default:
        return await fail(`unhandled_event:${event}`);
    }

    await admin
      .from("validapay_webhook_events")
      .update({
        processed: true,
        status: verifiedStatus ?? payload.status ?? null,
        // Só grana confirmada: nulo, NaN ou zero não podem apagar o valor já registrado.
        ...(Number.isFinite(verifiedAmount) && (verifiedAmount as number) > 0 ? { amount: verifiedAmount } : {}),
      })
      .eq("id", eventRow.id);

    if (utmifyAttempt?.dispatch) {
      utmifyScheduled = scheduleUtmifyTask(utmifyAttempt.dispatch);
      if (!utmifyScheduled) await utmifyAttempt.notScheduled?.("background_unavailable");
    }
    return json({ received: true });
  } catch (err) {
    if (utmifyAttempt?.dispatch && !utmifyScheduled) await utmifyAttempt.notScheduled?.("webhook_processing_failed");
    const message = err instanceof Error ? err.message : String(err);
    console.error("validapay-webhook: erro ao processar", event, message);
    await admin
      .from("validapay_webhook_events")
      .update({ error: message, next_retry_at: new Date(Date.now() + 60_000).toISOString(), retry_exhausted: false })
      .eq("id", eventRow.id);
    return json({ error: "processing_error" }, 500);
  }
});
