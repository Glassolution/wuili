// Cupons promocionais da Velo.
// Nenhum cupom disponível para novas compras.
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

// Descontos retirados por decisão do dono em 03/12/2026.
export const COUPONS: CouponRule[] = [];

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
