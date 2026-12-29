export const norm = (v: unknown) =>
  String(v ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Estoque do fornecedor para um valor específico de variação (ex.: "Azul").
 *
 * IMPORTANTE: o C7Drop só informa estoque por variante quando o produto tem
 * `manageStock=true` (gravado como `stock_managed: true` pelo scraper). Na
 * maioria dos produtos esse dado não existe e a variante vem com `stock: 0`,
 * o que NÃO significa que aquela cor/tamanho acabou. Nesses casos devolvemos
 * `null` para o chamador cair no estoque do produto pai.
 */
export function estoqueDaVariante(variantsRaw: unknown, value: string): number | null {
  let parsed: unknown = variantsRaw;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); } catch { return null; }
  }
  if (!Array.isArray(parsed)) return null;
  const alvo = norm(value);
  let encontrado: number | null = null;
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const row = item as { value?: unknown; stock?: unknown; stock_managed?: unknown };
    if (norm(row.value) !== alvo) continue;
    // Só confiamos no número quando ele reflete dado real do fornecedor.
    if (row.stock_managed !== true) continue;
    const st = Math.max(0, Math.floor(Number(row.stock ?? 0)));
    encontrado = Math.max(encontrado ?? 0, st);
  }
  return encontrado;
}

/**
 * Custo de uma variação ligada à C7: por opção (c7_variation_id) ou por produto próprio
 * (c7_product_id). Sem ligação ou sem custo gravado devolve null e vale o custo do produto.
 */
export function custoDaVariante(variantsRaw: unknown, value: string): number | null {
  let parsed: unknown = variantsRaw;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); } catch { return null; }
  }
  if (!Array.isArray(parsed)) return null;
  const alvo = norm(value);
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const row = item as { value?: unknown; cost_price?: unknown; c7_variation_id?: unknown; c7_product_id?: unknown };
    if (norm(row.value) !== alvo || !(row.c7_variation_id || row.c7_product_id)) continue;
    const c = Number(row.cost_price);
    if (Number.isFinite(c) && c > 0) return c;
  }
  return null;
}
