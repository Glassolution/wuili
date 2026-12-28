// Filtro de faixa de preço do catálogo.
//
// O filtro existia só como enfeite: o dropdown trocava o rótulo e o valor
// nunca chegava à consulta. Definir as faixas como dados (em vez de if/else
// espalhado) permite testar as bordas e aplicá-las direto na query do Supabase.

/**
 * Faixas de preço em BRL, comparadas contra `catalog_products.cost_price` —
 * o mesmo campo que o card exibe. `min` é exclusivo e `max` é inclusivo, para
 * que as faixas particionem a reta sem sobreposição nem buraco: um produto de
 * exatamente R$ 50 cai só em "Até R$ 50".
 */
export type PriceRange = { min?: number; max?: number };

export const PRICE_OPTIONS = [
  "Todos os preços",
  "Até R$ 50",
  "R$ 50-150",
  "Acima de R$ 150",
] as const;

export type PriceOption = (typeof PRICE_OPTIONS)[number];

export const PRICE_RANGES: Record<PriceOption, PriceRange> = {
  "Todos os preços": {},
  "Até R$ 50": { max: 50 },
  "R$ 50-150": { min: 50, max: 150 },
  "Acima de R$ 150": { min: 150 },
};

/** Retorna a faixa a aplicar, ou `null` quando não há filtro de preço. */
export function priceRangeFor(option: PriceOption): PriceRange | null {
  const range = PRICE_RANGES[option];
  if (!range) return null;
  return range.min === undefined && range.max === undefined ? null : range;
}

/**
 * Espelha em memória a regra aplicada na query, para os testes conseguirem
 * verificar as bordas sem subir um banco.
 */
export function matchesPriceRange(price: number, option: PriceOption): boolean {
  const range = priceRangeFor(option);
  if (!range) return true;
  if (range.min !== undefined && price <= range.min) return false;
  if (range.max !== undefined && price > range.max) return false;
  return true;
}
