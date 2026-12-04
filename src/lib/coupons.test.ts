import { describe, expect, it } from "vitest";
import { validateCoupon } from "./coupons";
import { VELO_PLAN_PRICES } from "./planPricing";

// Voucher do funil /vender: o mesmo arquivo existe em supabase/functions/_shared/coupons.ts.
describe("PRIMEIROACESSO", () => {
  const antesDoFim = new Date("2026-12-02T12:00:00-03:00");

  it("Pro mensal sai por R$ 49,90 no 1º mês", () => {
    const conta = validateCoupon("PRIMEIROACESSO", "pro", "monthly", VELO_PLAN_PRICES.pro.monthly, antesDoFim);
    expect(conta.ok).toBe(true);
    expect(conta.total).toBe(49.9);
  });

  it("Base mensal sai por R$ 34,93 no 1º mês (30%)", () => {
    const conta = validateCoupon("PRIMEIROACESSO", "base", "monthly", VELO_PLAN_PRICES.base.monthly, antesDoFim);
    expect(conta.ok).toBe(true);
    expect(conta.percentOff).toBe(30);
    expect(conta.total).toBe(34.93);
  });

  it("não vale no anual nem no Business", () => {
    expect(validateCoupon("PRIMEIROACESSO", "base", "annual", VELO_PLAN_PRICES.base.annual, antesDoFim).ok).toBe(false);
    expect(validateCoupon("PRIMEIROACESSO", "business", "monthly", VELO_PLAN_PRICES.business.monthly, antesDoFim).ok).toBe(false);
  });
});

describe("BOASVINDAS", () => {
  const antesDoFim = new Date("2026-12-02T12:00:00-03:00");

  it("dá 15% só no anual dos três planos", () => {
    for (const plano of ["base", "pro", "business"] as const) {
      const conta = validateCoupon("BOASVINDAS", plano, "annual", VELO_PLAN_PRICES[plano].annual, antesDoFim);
      expect(conta.ok).toBe(true);
      expect(conta.percentOff).toBe(15);
      expect(conta.coupon?.contaNovaHoras).toBe(48);
    }
    expect(validateCoupon("BOASVINDAS", "pro", "monthly", VELO_PLAN_PRICES.pro.monthly, antesDoFim).ok).toBe(false);
  });

  it("Pro anual sai por R$ 732,56 na 1ª cobrança", () => {
    expect(validateCoupon("BOASVINDAS", "pro", "annual", VELO_PLAN_PRICES.pro.annual, antesDoFim).total).toBe(732.56);
  });
});

describe("um desconto de entrada por conta", () => {
  it("voucher do /vender e oferta de boas-vindas são de primeira compra", () => {
    const quando = new Date("2026-12-02T12:00:00-03:00");
    expect(validateCoupon("PRIMEIROACESSO", "pro", "monthly", VELO_PLAN_PRICES.pro.monthly, quando).coupon?.primeiraCompra).toBe(true);
    expect(validateCoupon("BOASVINDAS", "pro", "annual", VELO_PLAN_PRICES.pro.annual, quando).coupon?.primeiraCompra).toBe(true);
  });
});
