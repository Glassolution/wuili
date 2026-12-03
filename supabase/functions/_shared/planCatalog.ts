/**
 * Preços dos planos da Velo: fonte única para o painel (src/lib/planPricing.ts
 * reexporta daqui) e para o Tilo, que gera o texto dos planos a partir destas
 * constantes em vez de um texto escrito à mão que envelhece.
 *
 * Mensal: Base R$ 39,90 e Pro R$ 79,90 desde 03/12/2026, sem descontos.
 * O valor cobrado de fato é o preço cadastrado na ValidaPay (secrets
 * VALIDAPAY_PRICE_BASE/PRO); este arquivo e o validapay-checkout só espelham.
 * Anual e vitalício não mudaram (não estão à venda).
 */
export type VeloPaidPlanId = "base" | "pro" | "business";

export const VELO_PLAN_PRICES: Record<VeloPaidPlanId, { monthly: number; annual: number; lifetime: number; compareAt: number }> = {
  base: { monthly: 39.9, annual: 430.92, lifetime: 89.9, compareAt: 107.88 },
  pro: { monthly: 79.9, annual: 861.84, lifetime: 179.8, compareAt: 215.76 },
  business: { monthly: 189.9, annual: 2278.8, lifetime: 427.9, compareAt: 513.48 },
};

// Teste de 2 semanas (desde 2026-11-20): Vitalício fora da venda.
// Só esconde a oferta (modal de planos, checkout, landing). Quem já comprou
// continua vitalício: a regra é subscriptions.purchase_kind, que não muda.
// Para voltar a vender: true.
export const LIFETIME_PLAN_ENABLED = false;

// Novas compras sem cupons, oferta de boas-vindas ou desconto de indicação.
export const PLAN_DISCOUNTS_ENABLED: boolean = false;
