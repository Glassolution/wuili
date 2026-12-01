import { assertEquals } from "jsr:@std/assert";
import { buildCheckoutDiscounts } from "./discounts.ts";

Deno.test("PRIMEIROACESSO aplica 44,4939% no Pix e no cartão só na primeira cobrança", () => {
  const discounts = buildCheckoutDiscounts(44.4939);

  assertEquals(discounts.map((discount) => discount.paymentMethod), ["pix", "creditcard"]);
  for (const discount of discounts) {
    assertEquals(discount.type, "PERCENTAGE");
    assertEquals(discount.value, 44.4939);
    assertEquals(discount.fromCycle, 1);
    assertEquals(discount.toCycle, 1);
    assertEquals(discount.durationMonths, 1);
  }
});

Deno.test("sem desconto não envia registros ao checkout", () => {
  assertEquals(buildCheckoutDiscounts(0), []);
});
