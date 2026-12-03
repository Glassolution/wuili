import { getSellerAccessToken } from "../../_shared/mlSellerToken.ts";
import { mlFetch } from "../../_shared/mlClient.ts";
import type { Db } from "./dados.ts";

export function calcularSobraLiquida(preco: number, custo: number, tarifa: number, frete: number): number | null {
  if (![preco, custo, tarifa, frete].every(Number.isFinite) || preco <= 0 || custo <= 0 || tarifa < 0 || frete < 0) return null;
  return Math.round((preco - custo - tarifa - frete) * 100) / 100;
}

/** Exact provider quote or unavailable: never invent a tariff or accept an unknown loss. */
export async function cotarSobra(db: Db, userId: string, itemId: string, preco: number, custo: number): Promise<number | null> {
  const token = await getSellerAccessToken(db, userId);
  if (!token.ok) return null;
  const headers = { Authorization: `Bearer ${token.accessToken}` };
  const itemRes = await mlFetch(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}`, { headers });
  if (!itemRes.ok) return null;
  const item = await itemRes.json();
  if (!item.category_id || !item.listing_type_id) return null;
  const query = new URLSearchParams({ price: String(preco), category_id: item.category_id, listing_type_id: item.listing_type_id });
  const feeRes = await mlFetch(`https://api.mercadolibre.com/sites/MLB/listing_prices?${query}`, { headers });
  if (!feeRes.ok) return null;
  const feeBody = await feeRes.json();
  const fee = Array.isArray(feeBody) ? feeBody.find((f) => f.listing_type_id === item.listing_type_id) : feeBody;
  if (typeof fee?.sale_fee_amount !== "number") return null;
  let frete = 0;
  if (item.shipping?.free_shipping || preco >= 79) {
    if (!token.mlUserId) return null;
    const shippingQuery = new URLSearchParams({ item_id: itemId, item_price: String(preco) });
    const res = await mlFetch(`https://api.mercadolibre.com/users/${token.mlUserId}/shipping_options/free?${shippingQuery}`, { headers });
    if (!res.ok) return null;
    const shipping = await res.json();
    const amount = shipping.coverage?.all_country?.list_cost;
    if (typeof amount !== "number" || amount < 0) return null;
    frete = amount;
  }
  return calcularSobraLiquida(preco, custo, fee.sale_fee_amount, frete);
}