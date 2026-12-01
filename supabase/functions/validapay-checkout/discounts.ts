export type CheckoutDiscount = {
  type: "PERCENTAGE";
  value: number;
  paymentMethod: "pix" | "creditcard";
  fromCycle: 1;
  toCycle: 1;
  durationMonths: 1;
};

/**
 * A ValidaPay exige paymentMethod em cada desconto. Dois registros mantêm o
 * mesmo benefício no Pix e no cartão, somente na primeira cobrança.
 */
export function buildCheckoutDiscounts(percentOff: number): CheckoutDiscount[] {
  if (!(percentOff > 0)) return [];
  return (["pix", "creditcard"] as const).map((paymentMethod) => ({
    type: "PERCENTAGE",
    value: percentOff,
    paymentMethod,
    fromCycle: 1,
    toCycle: 1,
    durationMonths: 1,
  }));
}
