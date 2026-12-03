import { assertEquals } from "jsr:@std/assert";
import { validateCoupon } from "../_shared/coupons.ts";
import { VELO_PLAN_PRICES, PLAN_DISCOUNTS_ENABLED } from "../_shared/planCatalog.ts";
Deno.test("novas compras têm valores integrais, sem cupons nem indicação", () => {
  assertEquals(PLAN_DISCOUNTS_ENABLED, false);
  assertEquals(VELO_PLAN_PRICES.base.monthly, 39.9);
  assertEquals(VELO_PLAN_PRICES.pro.monthly, 79.9);
  for (const code of ["PRIMEIROACESSO", "BOASVINDAS", "VELONACIONAL"]) {
    for (const plan of ["base", "pro", "business"] as const) {
      const amount = VELO_PLAN_PRICES[plan].monthly;
      const result = validateCoupon(code, plan, "monthly", amount);
      assertEquals(result.ok, false);
      assertEquals(result.discount, 0);
      assertEquals(result.total, amount);
    }
  }
});
