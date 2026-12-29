// Ligação suspeita com a C7 (29/12/2026, pedido do dono). Regra pura, sem I/O.
//
// A sync guarda em catalog_products.c7_preco_revisao o custo que veio da API quando ele
// foge mais de 30% do custo da Velo. Aumento ACIMA de 60% pode ser ligação com a variação
// errada: o produto segue ligado (o estoque continua sincronizando), mas NÃO é comprado
// pela API, nem no automático, até o admin conferir em "Ligações para conferir".
export const AUMENTO_SUSPEITO_PCT = 60;

type Revisao = { custo_atual?: unknown; custo_api?: unknown; diferenca_pct?: unknown; aprovar?: unknown };

function lerRevisao(raw: unknown): Revisao | null {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return null; }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Revisao) : null;
}

/** Aumento do custo em %, pela conta guardada; sem ela, refaz pelos dois custos. */
export function aumentoDaRevisao(raw: unknown): number | null {
  const r = lerRevisao(raw);
  if (!r) return null;
  const guardado = Number(r.diferenca_pct);
  if (r.diferenca_pct !== null && r.diferenca_pct !== undefined && Number.isFinite(guardado)) return guardado;
  const atual = Number(r.custo_atual), api = Number(r.custo_api);
  return atual > 0 && api > 0 ? (api / atual - 1) * 100 : null;
}

/** Preço em revisão com aumento acima de 60% e ainda sem o ok do admin. */
export function ligacaoSuspeita(raw: unknown): boolean {
  if (lerRevisao(raw)?.aprovar === true) return false;
  const aumento = aumentoDaRevisao(raw);
  return aumento !== null && aumento > AUMENTO_SUSPEITO_PCT;
}
