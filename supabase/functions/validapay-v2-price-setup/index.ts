import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createCheckoutSession, validaPayFetch } from "../_shared/validapay.ts";

const PRICE_ENV = {
  monthly: {
    base: "VALIDAPAY_PRICE_BASE",
    pro: "VALIDAPAY_PRICE_PRO",
    business: "VALIDAPAY_PRICE_BUSINESS",
  },
  annual: {
    base: "VALIDAPAY_PRICE_BASE_ANNUAL",
    pro: "VALIDAPAY_PRICE_PRO_ANNUAL",
    business: "VALIDAPAY_PRICE_BUSINESS_ANNUAL",
  },
} as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autenticado" }, 401);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: claims, error: claimsError } = await supabase.auth.getClaims(authHeader.slice(7));
  const userId = claims?.claims?.sub as string | undefined;
  if (claimsError || !userId) return json({ error: "Não autenticado" }, 401);

  const { data: adminRole } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (!adminRole) return json({ error: "not_admin" }, 403);

  const body = await req.json().catch(() => ({}));
  if (body?.action === "list_products") {
    const result = await validaPayFetch("/v1/products?limit=100", {
      method: "GET",
      scope: "products/read checkouts/read",
    });
    return json(result);
  }

  if (body?.action === "create_business") {
    const result = await validaPayFetch<{
      productId?: string;
      prices?: Array<{ priceId?: string; amount?: number; recurrenceType?: string }>;
    }>("/v1/products", {
      method: "POST",
      scope: "products/write products/read checkouts/write checkouts/read",
      body: JSON.stringify({
        name: "Velo Business v2",
        description: "Assinatura do plano Business da Velo",
        type: "RECURRING",
        statementDescriptor: "VELO BUSINESS",
        isActive: true,
        prices: [
          { title: "Mensal", amount: 189.9, currency: "BRL", recurrenceType: "MONTHLY", recurrenceInterval: 1 },
          { title: "Anual", amount: 2278.8, currency: "BRL", recurrenceType: "YEARLY", recurrenceInterval: 1 },
        ],
      }),
    });
    const monthly = result.prices?.find((price) => price.recurrenceType === "MONTHLY");
    const annual = result.prices?.find((price) => price.recurrenceType === "YEARLY");
    if (!monthly?.priceId || monthly.amount !== 189.9 || !annual?.priceId || annual.amount !== 2278.8) {
      throw new Error("Resposta inesperada ao criar os preços Business");
    }
    return json({ ok: true, created: { monthly, annual } });
  }

  if (body?.action === "create_base_pro") {
    const created: Record<string, unknown> = {};
    for (const [plan, amount] of [["base", 49.9], ["pro", 89.9]] as const) {
      const result = await validaPayFetch<{
        productId?: string;
        prices?: Array<{ priceId?: string; amount?: number; recurrenceType?: string }>;
      }>("/v1/products", {
        method: "POST",
        scope: "products/write products/read checkouts/write checkouts/read",
        body: JSON.stringify({
          name: `Velo ${plan === "base" ? "Base" : "Pro"} Mensal v2`,
          description: `Assinatura mensal do plano ${plan === "base" ? "Base" : "Pro"} da Velo`,
          type: "RECURRING",
          statementDescriptor: `VELO ${plan.toUpperCase()}`,
          isActive: true,
          prices: [{
            title: "Mensal",
            amount,
            currency: "BRL",
            recurrenceType: "MONTHLY",
            recurrenceInterval: 1,
          }],
        }),
      });
      const price = result.prices?.[0];
      if (!price?.priceId || price.amount !== amount || price.recurrenceType !== "MONTHLY") {
        throw new Error(`Resposta inesperada ao criar o preço ${plan}`);
      }
      created[plan] = { priceId: price.priceId, amount: price.amount };
    }
    return json({ ok: true, created });
  }

  if (body?.action !== "inspect") return json({ error: "Ação inválida" }, 400);

  const plans: Array<Record<string, unknown>> = [];
  for (const cycle of ["monthly", "annual"] as const) {
    for (const plan of ["base", "pro", "business"] as const) {
      const envName = PRICE_ENV[cycle][plan];
      const priceId = Deno.env.get(envName);
      if (!priceId) {
        plans.push({ plan, cycle, envName, configured: false, ok: false, error: "secret ausente" });
        continue;
      }
      try {
        const session = await createCheckoutSession({
          priceId,
          items: [{ priceId, quantity: 1 }],
          companyName: "Velo",
          allowedPaymentMethods: ["pix", "creditcard"],
          maxInstallments: 12,
          freeInstallments: 1,
          passFeesToCustomer: false,
          successUrl: "https://www.velods.com.br/assinatura/confirmada",
          failureUrl: "https://www.velods.com.br/dashboard/planos",
          metadata: { diag: "v2_price_setup" },
        });
        plans.push({ plan, cycle, envName, configured: true, ok: true, sessionId: session.id });
      } catch (error) {
        plans.push({
          plan,
          cycle,
          envName,
          configured: true,
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  return json({ ok: plans.every((plan) => plan.ok), plans });
});
