// Cupons promocionais da Velo.
// Regra atual: VELONACIONAL = 20% de desconto na PRIMEIRA cobrança,
// válido só no ciclo mensal e apenas nos planos Pro (R$ 89,90) e Business (R$ 189,90).
// A validação definitiva acontece na edge function `validapay-checkout`.

export type CouponRule = {
  code: string;
  percentOff: number;
  /** Porcentagem própria de um plano (vale no lugar de `percentOff` para ele). */
  percentOffByPlan?: Record<string, number>;
  plans: string[];
  cycles: string[];
  /** Apenas a 1ª cobrança recebe o desconto. */
  firstChargeOnly: boolean;
  /**
   * Só para conta criada há menos dessas horas e que nunca pagou um plano. Quem
   * confere é a `validapay-checkout` (aqui não dá para saber a idade da conta).
   */
  contaNovaHoras?: number;
  /**
   * Desconto de primeira compra: só para conta que nunca pagou um plano. Garante
   * que cada conta usa UM desconto de entrada (o voucher do /vender ou a oferta de
   * boas-vindas da landing), nunca os dois. Conferido na `validapay-checkout`.
   */
  primeiraCompra?: boolean;
  expiresAt: string; // ISO
};

export const COUPONS: CouponRule[] = [
  {
    code: "VELONACIONAL",
    percentOff: 20,
    plans: ["pro", "business"],
    cycles: ["monthly"],
    firstChargeOnly: true,
    // Uma semana de campanha.
    expiresAt: "2026-08-10T23:59:59-03:00",
  },
  {
    // Voucher do funil /vender ("Oportunidade primeiro acesso", 01/12/2026):
    // só a 1ª mensalidade, nos dois planos do funil (pedido do dono, 02/12/2026,
    // volta o desconto do Base): Pro R$ 89,90 → R$ 49,90, ou seja R$ 40 = 44,4939%
    // (a conta abaixo dá exatamente R$ 40,00); Base 30%, R$ 49,90 → R$ 34,93.
    // Chega no checkout pelo link do funil (`?cupom=`).
    // Validade e porcentagens ajustáveis aqui E em _shared/coupons.ts.
    code: "PRIMEIROACESSO",
    percentOff: 44.4939,
    percentOffByPlan: { base: 30 },
    plans: ["base", "pro"],
    cycles: ["monthly"],
    firstChargeOnly: true,
    primeiraCompra: true,
    expiresAt: "2027-06-30T23:59:59-03:00",
  },
  {
    // Oferta de boas-vindas (`src/lib/ofertaBoasVindas.ts`, 02/12/2026): 15% no
    // plano ANUAL (pedido do dono; antes 30%), só na 1ª cobrança, para conta com
    // menos de 48h que nunca pagou. É a única porta do anual: sem ela, a
    // `validapay-checkout` recusa o ciclo anual (trocado pelo vitalício).
    code: "BOASVINDAS",
    percentOff: 15,
    plans: ["base", "pro", "business"],
    cycles: ["annual"],
    firstChargeOnly: true,
    contaNovaHoras: 48,
    primeiraCompra: true,
    expiresAt: "2027-12-31T23:59:59-03:00",
  },
];

export const normalizeCouponCode = (code: string) =>
  code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

export type CouponValidation = {
  ok: boolean;
  reason: "not_found" | "expired" | "plan" | "cycle" | null;
  coupon: CouponRule | null;
  /** Porcentagem aplicada ao plano pedido (0 quando o cupom não vale). */
  percentOff: number;
  discount: number;
  total: number;
};

export const validateCoupon = (
  rawCode: string,
  plan: string,
  cycle: string,
  amount: number,
  now: Date = new Date(),
): CouponValidation => {
  const fail = (reason: CouponValidation["reason"]): CouponValidation => ({
    ok: false,
    reason,
    coupon: null,
    percentOff: 0,
    discount: 0,
    total: amount,
  });

  const code = normalizeCouponCode(rawCode);
  const coupon = COUPONS.find((item) => item.code === code);
  if (!coupon) return fail("not_found");
  if (now.getTime() > new Date(coupon.expiresAt).getTime()) return fail("expired");
  if (!coupon.cycles.includes(cycle)) return fail("cycle");
  if (!coupon.plans.includes(plan)) return fail("plan");

  const percentOff = coupon.percentOffByPlan?.[plan] ?? coupon.percentOff;
  const discount = Math.round(amount * percentOff) / 100;
  return {
    ok: true,
    reason: null,
    coupon,
    percentOff,
    discount,
    total: Math.round((amount - discount) * 100) / 100,
  };
};

export const COUPON_MESSAGES: Record<string, string> = {
  not_found: "Cupom inválido.",
  expired: "Este cupom expirou.",
  cycle: "Este cupom vale apenas para o plano mensal.",
  plan: "Este cupom vale apenas para os planos Pro e Business.",
};
