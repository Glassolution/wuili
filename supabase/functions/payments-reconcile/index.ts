// Reconciliação de pagamentos da Velo (cron a cada 5 min).
//
// Ataca a causa raiz do caso "webhook não chegou => cliente pagou duas vezes":
//  1) Reprocessa eventos de webhook que falharam (fila com backoff).
//  2) Verificação ativa: consulta na ValidaPay o status real de assinaturas
//     travadas em "pending" há mais de alguns minutos, em vez de esperar o
//     webhook, e ativa o acesso se o pagamento já foi confirmado no gateway.
//  3) Roda a detecção/estorno automático de cobranças duplicadas.
import { paidMonthlyPeriod } from "../_shared/paidMonthlyPeriod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { processProviderCancellation } from "../_shared/providerCancellation.ts";
import { auditProviderCancellations } from "../_shared/providerCancellationAudit.ts";
import { auditExpiredProviderSubscriptions } from "../_shared/subscriptionExpiryAudit.ts";
import { guardPaidSubscription } from "../_shared/subscriptionLifecycle.ts";
import { handleUpgradePayment, recoverUpgrades } from "../_shared/planUpgrade.ts";
import { getCharge, isConfirmedPayment, isPaidStatus, lookupPaymentStatus } from "../_shared/validapay.ts";
import { lifetimePaymentMatches, lifetimePeriod } from "../_shared/lifetimePlans.ts";
import { detectAndRefundDuplicates, logIncident } from "../_shared/paymentGuard.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-cron",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** Verificamos ativamente cobranças pendentes com mais de 45s e menos de 3 dias. */
const PENDING_MIN_AGE_MS = 45_000;

const PENDING_MAX_AGE_MS = 3 * 24 * 3600_000;
const RETRY_BACKOFF_MIN = [1, 5, 15, 60, 180, 360];
const MAX_WEBHOOK_ATTEMPTS = RETRY_BACKOFF_MIN.length;

const addMonths = (d: Date, n: number) => {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);

  try {
    const bearer = (req.headers.get("Authorization") ?? "").replace("Bearer ", "").trim();
    const isCron = req.headers.get("x-internal-cron") === "velo-payments";
    let isAdmin = !!bearer && bearer === serviceKey;

    if (!isAdmin && bearer) {
      try {
        const userClient = createClient(
          Deno.env.get("SUPABASE_URL")!,
          Deno.env.get("SUPABASE_ANON_KEY")!,
          { global: { headers: { Authorization: `Bearer ${bearer}` } } },
        );
        const { data: claimsData } = await userClient.auth.getClaims(bearer);
        const callerId = claimsData?.claims?.sub as string | undefined;
        if (callerId) {
          const { data: profile } = await admin
            .from("profiles").select("is_admin").eq("user_id", callerId).maybeSingle();
          isAdmin = !!profile?.is_admin;
        }
      } catch (_e) { /* token inválido */ }
    }
    if (!isAdmin && !isCron) return json({ error: "Não autorizado" }, 401);

    const nowIso = new Date().toISOString();
    const result = {
      webhooks_retried: 0,
      webhooks_recovered: 0,
      webhooks_exhausted: 0,
      pending_checked: 0,
      pending_recovered: 0,
      duplicates_refunded: 0,
    };
    const usersToAudit = new Set<string>();
    // Only newly enqueued explicit requests. No historical cancellation sweep.
    const { data: cancellationJobs, error: cancellationReadError } = await admin.from("provider_cancellation_requests")
      .select("subscription_id").in("state", ["pending", "processing"]).lte("next_retry_at", nowIso).limit(10);
    if (cancellationReadError) throw new Error(`cancellation_queue_read:${cancellationReadError.message}`);
    for (const job of cancellationJobs ?? []) await processProviderCancellation(admin, job.subscription_id);
    // De hora em hora: confere na ValidaPay se algum contrato cancelado na Velo ainda vai renovar.
    if (new Date().getUTCMinutes() < 5) {
      try {
        console.log("subscription-expiry-audit:", JSON.stringify(await auditExpiredProviderSubscriptions(admin)));
      } catch (e) {
        console.error("subscription-expiry-audit falhou:", e instanceof Error ? e.message : String(e));
      }
      try {
        console.log("provider-cancel-audit:", JSON.stringify(await auditProviderCancellations(admin)));
      } catch (e) {
        console.error("provider-cancel-audit falhou:", e instanceof Error ? e.message : String(e));
      }
    }
    await recoverUpgrades(admin);


    // ---------------------------------------------------------------
    // 1) Fila de reprocessamento de webhooks que falharam
    // ---------------------------------------------------------------
    const { data: failedEvents } = await admin
      .from("validapay_webhook_events")
      .select("id,event,charge_id,subscription_id,payment_id,amount,attempts,error,payload")
      .eq("processed", false)
      .eq("retry_exhausted", false)
      .not("next_retry_at", "is", null)
      .lte("next_retry_at", nowIso)
      .order("created_at", { ascending: true })
      .limit(25);

    for (const ev of failedEvents ?? []) {
      result.webhooks_retried++;
      const attempts = Number(ev.attempts ?? 0) + 1;
      let recovered = false;

      try {
        const paymentEvents = ["payment.success", "oneoff.payment.success", "subscription.activated", "subscription.renewed"];
        if (!paymentEvents.includes(ev.event)) {
          // Never turn cancellation/refund/failure notifications into activation.
          await admin.from("validapay_webhook_events").update({ next_retry_at: null, retry_exhausted: true,
            error: "non_payment_event_requires_manual_review" }).eq("id", ev.id);
          continue;
        }
        const reference = ev.charge_id ?? ev.payment_id ?? ev.subscription_id;
        if (reference) {
          const info = await lookupPaymentStatus(reference);
          if (isConfirmedPayment(info) && info) {
            const meta = (ev.payload?.metadata ?? {}) as Record<string, unknown>;
            recovered = await activateFromReference(admin, {
              chargeId: info.chargeId ?? ev.charge_id,
              subscriptionId: ev.subscription_id,
              amount: info.amount ?? null,
              paidAt: info.paidAt ?? null,
              eventId: ev.id,
              userId: typeof meta.user_id === "string" ? meta.user_id : null,
            }, usersToAudit);
          }
        }
      } catch (err) {
        console.error("payments-reconcile: retry falhou", ev.id, String(err));
      }

      if (recovered) {
        result.webhooks_recovered++;
        await admin.from("validapay_webhook_events")
          .update({ processed: true, error: null, attempts, last_attempt_at: nowIso, next_retry_at: null })
          .eq("id", ev.id);
      } else if (attempts >= MAX_WEBHOOK_ATTEMPTS) {
        result.webhooks_exhausted++;
        await admin.from("validapay_webhook_events")
          .update({ attempts, last_attempt_at: nowIso, next_retry_at: null, retry_exhausted: true })
          .eq("id", ev.id);
        await logIncident(admin, {
          kind: "webhook_retry_exhausted",
          severity: "critical",
          chargeId: ev.charge_id,
          amount: ev.amount ? Number(ev.amount) : null,
          message: `Webhook ${ev.event} falhou ${attempts}x (${ev.error}). Precisa de revisão manual.`,
          details: { webhook_event_id: ev.id },
        });
      } else {
        const delay = RETRY_BACKOFF_MIN[Math.min(attempts, RETRY_BACKOFF_MIN.length - 1)];
        await admin.from("validapay_webhook_events")
          .update({
            attempts,
            last_attempt_at: nowIso,
            next_retry_at: new Date(Date.now() + delay * 60_000).toISOString(),
          })
          .eq("id", ev.id);
      }
    }

    // ---------------------------------------------------------------
    // 2) Verificação ativa das assinaturas travadas em "pending"
    // ---------------------------------------------------------------
    const { data: pendings } = await admin
      .from("subscriptions")
      .select("id,user_id,plan,status,amount,purchase_kind,cancel_at_period_end,cancelled_at,current_period_end,validapay_charge_id,validapay_subscription_id,created_at")
      .eq("status", "pending")
      .lte("created_at", new Date(Date.now() - PENDING_MIN_AGE_MS).toISOString())
      .gte("created_at", new Date(Date.now() - PENDING_MAX_AGE_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(50);

    for (const sub of pendings ?? []) {
      const reference = sub.validapay_charge_id ?? sub.validapay_subscription_id;
      if (!reference) continue;
      result.pending_checked++;

      try {
        const info = await lookupPaymentStatus(reference);

        if (!isConfirmedPayment(info) || !info) continue;
        if (sub.purchase_kind === "lifetime" && !lifetimePaymentMatches(Number(sub.amount), info.amount)) continue;

        if (await guardPaidSubscription(admin, sub, { chargeId: info.chargeId ?? null, amount: info.amount ?? null, paidAt: info.paidAt ?? null })) continue;
        const now = new Date();
        const { error: pendingActivationError } = await admin.from("subscriptions").update({
          status: "active",
          provider: "validapay",
          payment_method: (info.paymentMethod ?? "pix").toString().toLowerCase(),
          validapay_charge_id: info.chargeId ?? sub.validapay_charge_id,
          current_period_start: now.toISOString(),
          current_period_end: addMonths(now, 1).toISOString(),
          ...(sub.purchase_kind === "lifetime" ? { ...lifetimePeriod, origin_paid_at: now.toISOString() } : {}),
          updated_at: now.toISOString(),
        }).eq("id", sub.id).eq("status", "pending");
        if (pendingActivationError) throw new Error(`pending_activation:${pendingActivationError.message}`);
        await admin.from("profiles").update({ plano: sub.plan }).eq("user_id", sub.user_id);

        result.pending_recovered++;
        usersToAudit.add(sub.user_id);

        await logIncident(admin, {
          kind: "pending_recovered",
          severity: "warning",
          userId: sub.user_id,
          subscriptionId: sub.id,
          chargeId: info.chargeId ?? reference,
          amount: sub.amount ? Number(sub.amount) : null,
          message: "Pagamento confirmado no gateway mas o webhook não chegou. Acesso liberado pela verificação ativa.",
          details: { reference, gateway_status: info.status },
        });

        await admin.from("notifications").insert({
          user_id: sub.user_id,
          title: "Pagamento confirmado ✅",
          message: `Seu plano ${sub.plan} já está ativo. Obrigado!`,
          type: "subscription",
        });
      } catch (err) {
        console.error("payments-reconcile: verificação ativa falhou", sub.id, String(err));
      }
    }

    // ---------------------------------------------------------------
    // 3) Duplicidades (clientes tocados agora + últimos pagantes)
    // ---------------------------------------------------------------
    const { data: recent } = await admin
      .from("subscriptions")
      .select("user_id")
      .in("status", ["active", "trialing"])
      .gte("updated_at", new Date(Date.now() - 48 * 3600_000).toISOString())
      .limit(500);
    for (const r of recent ?? []) usersToAudit.add(r.user_id);

    for (const userId of usersToAudit) {
      try {
        const out = await detectAndRefundDuplicates(admin, userId);
        result.duplicates_refunded += out.refunded;
      } catch (err) {
        console.error("payments-reconcile: duplicidade falhou", userId, String(err));
      }
    }

    console.log("payments-reconcile:", JSON.stringify(result));
    return json({ ok: true, ...result });
  } catch (error) {
    console.error("payments-reconcile: erro fatal", String(error));
    return json({ error: "Falha na reconciliação de pagamentos" }, 500);
  }
});

/** Ativa a assinatura correspondente a uma cobrança já confirmada no gateway. */
export async function activateFromReference(
  // deno-lint-ignore no-explicit-any -- cliente Supabase tipado em runtime
  admin: any,
  ref: {
    chargeId: string | null;
    subscriptionId: string | null;
    amount: number | null;
    userId?: string | null;
    paidAt?: string | null;
    eventId?: string | null;
  },
  usersToAudit: Set<string>,
): Promise<boolean> {
  if (await handleUpgradePayment(admin, ref.chargeId, ref.subscriptionId)) return true;
  // A cobrança pode não estar gravada na assinatura ainda (o checkout guarda
  // só a sessão cs_...). Por isso tentamos, em ordem: cobrança, assinatura do
  // gateway e, por fim, a última assinatura do usuário indicado no evento.
  const cols = "id,user_id,plan,status,amount,purchase_kind,cancel_at_period_end,cancelled_at,current_period_start,current_period_end,updated_at,validapay_charge_id";
  const byField = async (field: string, value: string) => {
    const { data } = await admin
      .from("subscriptions").select(cols).eq(field, value)
      .order("created_at", { ascending: false }).limit(1);
    return data?.[0] ?? null;
  };

  let sub = ref.chargeId ? await byField("validapay_charge_id", ref.chargeId) : null;
  if (!sub && ref.subscriptionId) sub = await byField("validapay_subscription_id", ref.subscriptionId);
  if (!sub && ref.userId) {
    const { data } = await admin
      .from("subscriptions").select(cols).eq("user_id", ref.userId)
      .in("status", ["pending", "expired"])
      .order("created_at", { ascending: false }).limit(1);
    sub = data?.[0] ?? null;
  }
  if (!sub) return false;
  if (await guardPaidSubscription(admin, sub, { chargeId: ref.chargeId, amount: ref.amount,
    paidAt: ref.paidAt ?? null, eventId: ref.eventId ?? null })) return true;
  if (sub.purchase_kind === "lifetime") {
    const info = await lookupPaymentStatus(ref.chargeId ?? ref.subscriptionId ?? "");
    if (!isConfirmedPayment(info) || !lifetimePaymentMatches(Number(sub.amount), info?.amount ?? null)) return false;
  }

  // Missing/older paidAt cannot prove a new cycle. A repeated event cannot extend access again.
  const paid = Date.parse(ref.paidAt ?? "");
  const recorded = Date.parse(sub.current_period_start ?? "");
  const end = Date.parse(sub.current_period_end ?? "");
  const renewal = Number.isFinite(paid) && (!Number.isFinite(recorded) || paid > recorded) && ref.chargeId !== sub.validapay_charge_id;
  if (sub.status !== "active" || (sub.purchase_kind !== "lifetime" && renewal)) {
    const now = new Date();
    const period = paidMonthlyPeriod(ref.paidAt ?? now.toISOString(), sub.current_period_end, Number.isFinite(end) ? end + 3 * 86400000 : null);
    const { data: activated, error: activationError } = await admin.from("subscriptions").update({
      status: "active",
      provider: "validapay",
      validapay_charge_id: ref.chargeId ?? undefined,
      validapay_subscription_id: ref.subscriptionId ?? undefined,
      current_period_start: period.start,
      current_period_end: period.end,
      ...(sub.purchase_kind === "lifetime" ? { ...lifetimePeriod, origin_paid_at: now.toISOString() } : {}),
      updated_at: now.toISOString(),
    }).eq("id", sub.id).eq("status", sub.status).eq("updated_at", sub.updated_at).select("id");
    if (activationError) throw new Error(`retry_activation:${activationError.message}`);
    if (!activated?.length) throw new Error("retry_activation_conflict");
    await admin.from("profiles").update({ plano: sub.plan }).eq("user_id", sub.user_id);
  }
  usersToAudit.add(sub.user_id);
  return true;
}
