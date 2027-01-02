// Cria uma sessão de checkout da ValidaPay (assinatura recorrente) para o usuário logado.
// A sessão é de uso único e retorna a URL hospedada da ValidaPay.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createCheckoutSession, isConfirmedPayment, lookupPaymentStatus, ValidaPayError } from "../_shared/validapay.ts";
import { LIFETIME_PLANS, lifetimePaymentMatches, lifetimePeriod } from "../_shared/lifetimePlans.ts";
import { validateCoupon } from "../_shared/coupons.ts";
import { quoteUpgrade, confirmUpgrade, readUpgrade } from "../_shared/planUpgrade.ts";
import { buildCheckoutDiscounts } from "./discounts.ts";
import { PLAN_DISCOUNTS_ENABLED } from "../_shared/planCatalog.ts";
import { MONTHLY_PRICE_ENV } from "../_shared/planPriceConfig.ts";
import { COLUNAS_DA_ASSINATURA, conferirAssinaturasVencidas, MENSAGENS, separarAssinaturas } from "./assinaturaVencida.ts";

const PRICE_ENV: Record<string, Record<string, string>> = {
  monthly: MONTHLY_PRICE_ENV,
  // Anual = mensal x 12 (preços cadastrados na ValidaPay).
  annual: {
    base: "VALIDAPAY_PRICE_BASE_ANNUAL",
    pro: "VALIDAPAY_PRICE_PRO_ANNUAL",
    business: "VALIDAPAY_PRICE_BUSINESS_ANNUAL",
  },
};

const PLAN_AMOUNT: Record<string, Record<string, number>> = {
  monthly: { base: 39.9, pro: 79.9, business: 189.9 },
  annual: { base: 430.92, pro: 861.84, business: 2278.8 },
};

const clienteAdmin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

/**
 * Desconto de primeira compra (voucher do /vender ou oferta de boas-vindas): só
 * para quem nunca pagou um plano (mesmos status que a indicação usa para "já
 * pagou"). Quem pagou com um desses descontos não consegue usar o outro depois.
 * Na dúvida, não vale.
 */
async function nuncaPagou(userId: string): Promise<boolean> {
  try {
    const { data: pagou, error } = await clienteAdmin()
      .from("subscriptions")
      .select("id")
      .eq("user_id", userId)
      .in("status", ["active", "cancelled", "past_due"])
      .limit(1)
      .maybeSingle();
    return !error && !pagou;
  } catch (err) {
    console.error("validapay-checkout: falha ao checar pagamento anterior", String(err));
    return false;
  }
}

/** Oferta de boas-vindas: conta criada há menos de `horas` e que nunca pagou. */
async function contaNovaSemPagamento(userId: string, horas: number): Promise<boolean> {
  try {
    const { data: quem, error } = await clienteAdmin().auth.admin.getUserById(userId);
    const criadaEm = quem?.user?.created_at ? new Date(quem.user.created_at).getTime() : Number.NaN;
    if (error || !Number.isFinite(criadaEm) || Date.now() - criadaEm > horas * 60 * 60 * 1000) return false;
    return await nuncaPagou(userId);
  } catch (err) {
    console.error("validapay-checkout: falha ao checar conta nova", String(err));
    return false;
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

async function recordCheckoutFailure(input: {
  severity: "critical" | "warning";
  userId: string | null;
  subscriptionId: string | null;
  message: string;
  details: Record<string, unknown>;
}): Promise<void> {
  try {
    const logAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const safeMessage = input.message
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
      .slice(0, 300);
    const { error } = await logAdmin.from("payment_incidents").insert({
      kind: "checkout_create_failed",
      severity: input.severity,
      user_id: input.userId,
      subscription_id: input.subscriptionId,
      message: safeMessage,
      details: input.details,
    });
    if (error) throw error;
  } catch (e) {
    console.error("validapay-checkout: falha ao registrar incidente", String(e));
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const startedAt = Date.now();
  let logUserId: string | null = null;
  let logPlan: string | null = null;
  let logCycle: string | null = null;
  let logPurchaseId: string | null = null;
  let pendingCreated = false;
  let stage: "before_pending" | "pending_insert" | "session_create" | "session_save" = "before_pending";

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autenticado" }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(
      authHeader.replace("Bearer ", ""),
    );
    if (claimsError || !claimsData?.claims) return json({ error: "Não autenticado" }, 401);

    const userId = claimsData.claims.sub as string;
    logUserId = userId;
    const email = claimsData.claims.email as string | undefined;

    let body: { plan?: string; cycle?: string; affiliate_code?: string; coupon?: string; action?: string; upgrade_id?: string; confirmed_amount?: number } = {};
    try {
      body = await req.json();
    } catch {
      /* corpo vazio */
    }
    const plan = String(body.plan ?? "").toLowerCase();
    logPlan = plan;
    const requestedCycle = String(body.cycle ?? "monthly").toLowerCase();
    if (!["monthly", "annual", "lifetime"].includes(requestedCycle)) return json({ error: "Ciclo inválido." }, 400);
    // O anual foi trocado pelo vitalício. Única exceção (pedido do dono, 02/12/2026):
    // a oferta de boas-vindas (cupom BOASVINDAS), para conta com menos de 48h que
    // nunca pagou. Conferido aqui, antes de qualquer outra coisa.
    if (requestedCycle === "annual") {
      const boasVindas = validateCoupon(String(body.coupon ?? ""), plan, "annual", PLAN_AMOUNT.annual[plan] ?? 0);
      const liberado =
        boasVindas.ok &&
        boasVindas.coupon?.code === "BOASVINDAS" &&
        Boolean(boasVindas.coupon.contaNovaHoras) &&
        (await contaNovaSemPagamento(userId, boasVindas.coupon.contaNovaHoras ?? 0));
      if (!liberado) {
        return json({ error: "O plano anual não está disponível para novas compras. Escolha o plano mensal." }, 400);
      }
    }
    const cycle = requestedCycle;
    logCycle = cycle;
    const upgradeAdmin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    if (body.action === "confirm_upgrade" || body.action === "upgrade_status") {
      if (typeof body.upgrade_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.upgrade_id) ||
        typeof body.confirmed_amount !== "number" || !Number.isFinite(body.confirmed_amount)) return json({ error: "Confirmação de upgrade inválida." }, 400);
      return json(body.action === "upgrade_status" ? await readUpgrade(upgradeAdmin, userId, body.upgrade_id) :
        await confirmUpgrade(upgradeAdmin, userId, body.upgrade_id, body.confirmed_amount));
    }
    const upgradeQuote = await quoteUpgrade(upgradeAdmin, userId, plan, cycle);
    if (body.action === "quote") return json(upgradeQuote);
    if (upgradeQuote.upgrade) return json({ ...upgradeQuote, error: "Confira a diferença e confirme o upgrade antes de pagar." }, 409);
    const lifetimePlan = plan === "base" || plan === "pro" || plan === "business" ? LIFETIME_PLANS[plan] : null;
    const priceEnv = cycle === "lifetime" ? lifetimePlan?.priceId : PRICE_ENV[cycle]?.[plan];
    if (!priceEnv) return json({ error: "Plano inválido. Use base, pro ou business." }, 400);

    // Código de indicação é OPCIONAL: quem não veio de afiliado simplesmente
    // não envia nada e o checkout segue normalmente.
    let affiliateCode: string | null = null;
    const rawAffiliate = String(body.affiliate_code ?? "").trim().toUpperCase();
    if (rawAffiliate && /^[A-Z0-9_-]{3,32}$/.test(rawAffiliate)) {
      // RLS em `affiliates` só deixa o dono ver o próprio registro; o comprador
      // precisa validar o código de OUTRA pessoa, então essa consulta pontual
      // (uma coluna, filtrada por código) usa service role. O resto segue no
      // client do usuário.
      const affiliateLookup = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false } },
      );
      const { data: affiliate } = await affiliateLookup
        .from("affiliates")
        .select("code")
        .eq("code", rawAffiliate)
        .eq("is_active", true)
        .maybeSingle();
      affiliateCode = affiliate?.code ?? null;
      if (!affiliateCode) {
        console.warn("validapay-checkout: código de afiliado ignorado", rawAffiliate);
      }
    }


    const priceId = cycle === "lifetime" ? lifetimePlan?.priceId : Deno.env.get(priceEnv);
    if (!priceId) {
      return json(
        { error: `Preço do plano ${plan} (${cycle}) não configurado (${priceEnv}).` },
        500,
      );
    }

    // Cupom promocional (validação definitiva no servidor). Um cupom inválido
    // para o plano/ciclo escolhido é simplesmente ignorado — nunca bloqueia a compra.
    const baseAmount = cycle === "lifetime" ? lifetimePlan?.amount ?? 0 : PLAN_AMOUNT[cycle][plan] ?? 0;
    const couponResult = body.coupon
      ? validateCoupon(String(body.coupon), plan, cycle, baseAmount)
      : null;
    let coupon = couponResult?.ok ? couponResult : null;
    // Cupom de conta nova (BOASVINDAS): só vale se a conta tem menos de N horas e
    // nunca pagou um plano. Fora disso, é ignorado como qualquer cupom inválido.
    if (coupon?.coupon?.contaNovaHoras && !(await contaNovaSemPagamento(userId, coupon.coupon.contaNovaHoras))) {
      console.warn("validapay-checkout: cupom de conta nova ignorado", coupon.coupon.code, userId);
      coupon = null;
    }
    // Um desconto de entrada por conta: quem já pagou (com ou sem cupom) não usa outro.
    if (coupon?.coupon?.primeiraCompra && !(await nuncaPagou(userId))) {
      console.warn("validapay-checkout: cupom de primeira compra ignorado (já pagou antes)", coupon.coupon.code, userId);
      coupon = null;
    }
    if (body.coupon && !coupon) {
      console.warn("validapay-checkout: cupom ignorado", body.coupon, plan, cycle);
    }

    // Desconto de indicação: 15% na PRIMEIRA cobrança para OS DOIS lados.
    //  - Convidado: entrou pelo link de convite (/convite/:token).
    //  - Convidador: tem crédito liberado porque um amigo convidado já pagou,
    //    e ele mesmo ainda não assinou.
    const referralLookup = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );
    let referralPercentOff = 0;
    let referralId: string | null = null;
    if (PLAN_DISCOUNTS_ENABLED) try {
      const { data: referral } = await referralLookup
        .from("referrals")
        .select("id,status")
        .eq("invited_user_id", userId)
        .in("status", ["linked", "pending"])
        .limit(1)
        .maybeSingle();
      if (referral) {
        referralPercentOff = 15;
        referralId = referral.id as string;
      }

      if (!referralId) {
        // Convidador: só vale se ele nunca teve assinatura paga.
        const { data: paidBefore } = await referralLookup
          .from("subscriptions")
          .select("id")
          .eq("user_id", userId)
          .in("status", ["active", "cancelled", "past_due"])
          .limit(1)
          .maybeSingle();
        if (!paidBefore) {
          const { data: credit } = await referralLookup
            .from("referrals")
            .select("id")
            .eq("inviter_id", userId)
            .eq("status", "subscribed")
            .eq("inviter_rewarded", true)
            .order("subscribed_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          if (credit) {
            referralPercentOff = 15;
            referralId = credit.id as string;
          }
        }
      }
    } catch (err) {
      console.error("validapay-checkout: falha ao checar indicação", String(err));
    }

    // Não acumula com cupom: vale o maior desconto.
    const couponPercentOff = coupon?.percentOff ?? 0;
    const discountPercent = PLAN_DISCOUNTS_ENABLED ? Math.max(couponPercentOff, referralPercentOff) : 0;
    const discountSource = discountPercent === 0
      ? null
      : referralPercentOff >= couponPercentOff
      ? "referral"
      : "coupon";





    const origin = req.headers.get("origin") ?? Deno.env.get("APP_URL") ?? "https://www.velods.com.br";

    // Atenção: a logo do checkout hospedado NÃO vem daqui. A ValidaPay usa a
    // imagem da própria conta (pathLogo = customer-logo/<accountNumber>), que só
    // muda no painel da ValidaPay. Enviamos a URL apenas por compatibilidade.
    const logoUrl =
      "https://nqzpoioxvbqavrtphtoa.supabase.co/storage/v1/object/public/assets/branding%2Fvalidapay-logo.png";

    const purchaseId = crypto.randomUUID();
    const basePayload: Record<string, unknown> = {
      priceId,
      // A ValidaPay coleta os dados pessoais e a forma de pagamento uma única vez.
      items: [{ priceId, quantity: 1 }],
      companyName: "Velo",
      logoUrl,
      companyLogoUrl: logoUrl,
      logo: logoUrl,
      // Identidade Velo: botão preto, mas textos escuros para manter a leitura nítida.
      primaryColor: "#000000",
      secondaryColor: "#FFFFFF",
      fontColor: "#111827",
      successUrl: `${origin}/assinatura/confirmada?plan=${plan}&cycle=${cycle}&sid=${purchaseId}`,
      failureUrl: `${origin}/dashboard/planos?checkout=falha`,
      // "Voltar para a Velo" no checkout hospedado — enviamos os nomes
      // aceitos pela API para garantir que o link de retorno apareça.
      cancelUrl: `${origin}/dashboard/planos?checkout=cancelado`,
      backUrl: `${origin}/dashboard/planos?checkout=cancelado`,
      returnUrl: `${origin}/dashboard/planos?checkout=cancelado`,
      companyUrl: `${origin}/dashboard/planos`,
      websiteUrl: `${origin}/dashboard/planos`,
      metadata: {
        user_id: userId,
        plan,
        cycle,
        purchase_kind: cycle === "lifetime" ? "lifetime" : "recurring",
        velo_purchase_id: purchaseId,
        ...(affiliateCode ? { affiliate_code: affiliateCode } : {}),
        ...(discountSource === "coupon" && coupon?.coupon ? { coupon_code: coupon.coupon.code } : {}),
        ...(discountSource === "referral" ? { referral_discount: "15", referral_id: referralId ?? "" } : {}),
      },
      // Desconto só na 1ª cobrança; a ValidaPay exige um registro por meio.
      ...(discountPercent > 0 ? { discounts: buildCheckoutDiscounts(discountPercent) } : {}),


    };

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    // Antifraude de cobrança dupla: antes de abrir um novo checkout, confirmamos
    // no gateway se alguma tentativa recente do próprio usuário já foi paga.
    // Sem isso, um webhook atrasado fazia o cliente pagar duas vezes.
    //
    // IMPORTANTE: assinatura ativa só bloqueia o checkout do MESMO plano (ou de
    // um plano inferior). Upgrade (ex.: Base -> Pro) precisa passar, senão o
    // cliente pagante fica preso no plano inicial.
    const PLAN_RANK: Record<string, number> = { gratis: 0, go: 1, base: 1, plus: 2, pro: 2, business: 3 };
    const requestedRank = PLAN_RANK[plan] ?? 0;

    const { data: activeSubs, error: activeSubsError } = await admin
      .from("subscriptions")
      .select(COLUNAS_DA_ASSINATURA)
      .eq("user_id", userId)
      .in("status", ["active", "trialing"]);
    if (activeSubsError) {
      console.error("validapay-checkout: falha ao ler assinaturas", activeSubsError.message);
      return json({ error: MENSAGENS.indisponivel.error }, MENSAGENS.indisponivel.status);
    }

    // Mensal da ValidaPay com o período vencido não conta como plano ativo.
    const activeNow = separarAssinaturas(activeSubs ?? []).validas
      .map((s) => ({ plan: String(s.plan ?? "").toLowerCase(), rank: PLAN_RANK[String(s.plan ?? "").toLowerCase()] ?? 0 }))
      .sort((a, b) => b.rank - a.rank)[0];

    if (activeNow && requestedRank <= activeNow.rank) {
      await admin.from("profiles").update({ plano: activeNow.plan }).eq("user_id", userId);
      return json({
        alreadyActive: true,
        plan: activeNow.plan,
        error: requestedRank === activeNow.rank
          ? "Sua assinatura deste plano já está ativa."
          : "Você já está em um plano superior. Para reduzir o plano, fale com o suporte.",
      }, 409);
    }
    const isUpgrade = Boolean(activeNow) && requestedRank > (activeNow?.rank ?? 0);
    if (isUpgrade) {
      console.log("validapay-checkout: upgrade liberado", { userId, de: activeNow?.plan, para: plan });
    }

    const { data: recentPendings } = await admin
      .from("subscriptions")
      .select("id,plan,amount,purchase_kind,validapay_charge_id,validapay_subscription_id")
      .eq("user_id", userId)
      .eq("status", "pending")
      .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(5);

    for (const p of recentPendings ?? []) {
      const reference = p.validapay_charge_id ?? p.validapay_subscription_id;
      if (!reference) continue;
      try {
        const info = await lookupPaymentStatus(reference);
        if (!isConfirmedPayment(info) || !info) continue;
        if (p.purchase_kind === "lifetime" && !lifetimePaymentMatches(Number(p.amount), info.amount)) continue;

        const now = new Date();
        const periodEnd = new Date(now);
        periodEnd.setMonth(periodEnd.getMonth() + 1);
        await admin.from("subscriptions").update({
          status: "active",
          provider: "validapay",
          payment_method: (info.paymentMethod ?? "pix").toString().toLowerCase(),
          validapay_charge_id: info.chargeId ?? p.validapay_charge_id,
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          ...(p.purchase_kind === "lifetime" ? lifetimePeriod : {}),
          updated_at: now.toISOString(),
        }).eq("id", p.id);
        await admin.from("profiles").update({ plano: p.plan }).eq("user_id", userId);
        // Só bloqueia se a cobrança confirmada for do mesmo plano (ou melhor).
        // Upgrade para um plano superior continua o fluxo normalmente.
        const paidRank = PLAN_RANK[String(p.plan ?? "").toLowerCase()] ?? 0;
        if (requestedRank > paidRank) {
          console.log("validapay-checkout: pendência confirmada de plano inferior, upgrade segue", { userId, pago: p.plan, novo: plan });
          continue;
        }
        console.log("validapay-checkout: pagamento anterior já pago, checkout bloqueado", { userId, plan: p.plan });
        return json({ alreadyActive: true, plan: p.plan, error: "Encontramos um pagamento seu já confirmado. Seu plano foi liberado — não é preciso pagar de novo." }, 409);
      } catch (err) {
        console.error("validapay-checkout: falha ao verificar pendência", String(err));
      }
    }

    // A API usa `creditcard` (sem underscore). O valor anterior `credit_card`
    // era ignorado pelo checkout hospedado, por isso apenas o Pix aparecia.
    const refreshedQuote = await quoteUpgrade(admin, userId, plan, cycle);
    if (refreshedQuote.upgrade) return json({ ...refreshedQuote, error: "Encontramos seu plano pago. Confira a diferença antes de confirmar o upgrade." }, 409);

    // Última conferência antes de abrir o pagamento: pode cancelar o contrato Pix vencido.
    const vencidas = await conferirAssinaturasVencidas(admin, { userId, email }, activeSubs ?? []);
    if (!vencidas.liberado) {
      console.warn("validapay-checkout: assinatura vencida bloqueou o pagamento", { userId, motivo: vencidas.motivo });
      return json({
        error: vencidas.error,
        ...(vencidas.motivo === "pagamento_confirmado" ? { alreadyActive: true, plan: vencidas.plan } : {}),
      }, vencidas.status);
    }
    stage = "pending_insert";
    logPurchaseId = purchaseId;
    const { error: pendingError } = await admin.from("subscriptions").insert({
      id: purchaseId,
      user_id: userId,
      plan,
      status: "pending",
      provider: "validapay",
      payment_method: "pix",
      amount: Math.round(baseAmount * (1 - discountPercent / 100) * 100) / 100,
      ...(discountPercent > 0 ? { discount_percent: discountPercent, original_amount: baseAmount } : {}),
      ...(referralId && discountSource === "referral" ? { referral_id: referralId } : {}),
      purchase_kind: cycle === "lifetime" ? "lifetime" : "recurring",
    });
    if (pendingError) throw new Error("Não foi possível registrar seu pagamento. Tente novamente.");
    pendingCreated = true;
    stage = "session_create";
    const session = await createCheckoutSession({
      ...basePayload,
      allowedPaymentMethods: ["pix", "creditcard"],
      maxInstallments: 12,
      freeInstallments: 1,
      passFeesToCustomer: false,
    });

    stage = "session_save";
    const { error: sessionError } = await admin.from("subscriptions")
      .update({ validapay_subscription_id: session.id }).eq("id", purchaseId);
    if (sessionError) throw new Error("Não foi possível registrar o checkout. Tente novamente.");

    console.log("validapay-checkout: sessão criada", { userId, plan, cycle, sessionId: session.id });
    return json({ url: session.url, sessionId: session.id });
  } catch (err) {
    const message = err instanceof ValidaPayError
      ? `${err.message}`
      : err instanceof Error
        ? err.message
        : String(err);
    console.error("validapay-checkout erro", message);

    // Falha do lado do gateway (conta do adquirente indisponível): o cliente não
    // tem o que corrigir, então mostramos um aviso claro em vez de erro técnico.
    const code = (err instanceof ValidaPayError
      ? (err.details as { error?: { code?: string } } | null)?.error?.code
      : null) ?? "";
    await recordCheckoutFailure({
      severity: code === "ACCOUNT_NOT_FOUND" ||
          (err instanceof ValidaPayError && (err.status === 404 || err.status >= 500))
        ? "critical"
        : "warning",
      userId: logUserId,
      subscriptionId: pendingCreated ? logPurchaseId : null,
      message,
      details: {
        plan: logPlan,
        cycle: logCycle,
        stage,
        http_status: err instanceof ValidaPayError ? err.status : null,
        gateway_code: code || null,
        duration_ms: Date.now() - startedAt,
      },
    });
    if (code === "ACCOUNT_NOT_FOUND" || (err instanceof ValidaPayError && err.status === 404)) {
      return json(
        {
          error:
            "Nosso sistema de pagamento está temporariamente indisponível. Já estamos resolvendo — tente novamente em alguns minutos ou fale com o suporte.",
          code: "gateway_unavailable",
        },
        503,
      );
    }
    return json({ error: `Checkout indisponível: ${message}` }, 500);

  }
});
