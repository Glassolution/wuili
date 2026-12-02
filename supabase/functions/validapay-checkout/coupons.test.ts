import { assertEquals } from "jsr:@std/assert";
import { validateCoupon } from "../_shared/coupons.ts";
import { buildCheckoutDiscounts } from "./discounts.ts";

const now = new Date("2026-12-02T10:28:00Z");

Deno.test("Base mensal: 30%, R$ 34,93, Pix e cartão somente ciclo 1", () => {
  const result = validateCoupon("PRIMEIROACESSO", "base", "monthly", 49.9, now);
  assertEquals(result.ok, true);
  assertEquals(result.total, 34.93);
  assertEquals(buildCheckoutDiscounts(result.percentOff), [
    { type: "PERCENTAGE", value: 30, paymentMethod: "pix", fromCycle: 1, toCycle: 1, durationMonths: 1 },
    { type: "PERCENTAGE", value: 30, paymentMethod: "creditcard", fromCycle: 1, toCycle: 1, durationMonths: 1 },
  ]);
});

Deno.test("Pro mensal: 44,4939%, R$ 49,90", () => {
  const result = validateCoupon("PRIMEIROACESSO", "pro", "monthly", 89.9, now);
  assertEquals(result.ok, true);
  assertEquals(result.percentOff, 44.4939);
  assertEquals(result.total, 49.9);
});

Deno.test("PRIMEIROACESSO não vale no anual", () => {
  for (const plan of ["base", "pro"]) {
    assertEquals(validateCoupon("PRIMEIROACESSO", plan, "annual", 430.92, now).ok, false);
  }
});

Deno.test("PRIMEIROACESSO não vale no Business", () => {
  assertEquals(validateCoupon("PRIMEIROACESSO", "business", "monthly", 189.9, now).ok, false);
});

Deno.test("PRIMEIROACESSO expira após 30/06/2027", () => {
  assertEquals(validateCoupon("PRIMEIROACESSO", "base", "monthly", 49.9, new Date("2027-06-30T23:59:59-03:00")).ok, true);
  assertEquals(validateCoupon("PRIMEIROACESSO", "base", "monthly", 49.9, new Date("2027-07-01T00:00:00-03:00")).ok, false);
});