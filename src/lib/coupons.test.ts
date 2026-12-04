import { describe, expect, it } from "vitest";
import { validateCoupon } from "./coupons";
import { validateCoupon as validateServerCoupon } from "../../supabase/functions/_shared/coupons";
import { PLAN_DISCOUNTS_ENABLED, VELO_PLAN_PRICES } from "../../supabase/functions/_shared/planCatalog";

describe("planos sem descontos", () => {
  it("desliga também descontos de indicação", () => expect(PLAN_DISCOUNTS_ENABLED).toBe(false));
  it.each(["PRIMEIROACESSO", "BOASVINDAS", "VELONACIONAL"])("%s não reduz novas compras no site nem no servidor", (code) => {
    for (const validate of [validateCoupon, validateServerCoupon]) {
      for (const plan of ["base", "pro", "business"] as const) {
        for (const cycle of ["monthly", "annual"] as const) {
          const amount = VELO_PLAN_PRICES[plan][cycle];
          const result = validate(code, plan, cycle, amount, new Date("2026-12-03T19:45:00Z"));
          expect(result.ok).toBe(false);
          expect(result.discount).toBe(0);
          expect(result.total).toBe(amount);
        }
      }
    }
  });
});
