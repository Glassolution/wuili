// Produto fora da compra pela API até o admin conferir (29/12/2026, pedido do dono). Sem I/O.
// Dois casos: preço em revisão com aumento acima de 60% (c7Suspeita.ts) e duas ou mais
// variações da Velo no MESMO produto/opção da C7: qualquer uma vendida compraria o mesmo item.
import { normTexto, type VarianteVelo } from "./c7Link.ts";
import { ligacaoSuspeita } from "./c7Suspeita.ts";
import { variacoesReais } from "./c7Variacao.ts";

export type ProdutoConferivel = {
  c7_link_status: string | null;
  c7_product_id: string | null;
  variants: unknown;
  c7_preco_revisao: unknown;
  /** Ligação das variações que o admin confirmou (0118). */
  c7_variacoes_ok: unknown;
};

const lerVariantes = (raw: unknown): VarianteVelo[] => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
};
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Retrato da ligação (variação → produto/opção da C7) quando duas variações diferentes
 * caem no mesmo item; `null` quando cada uma tem o seu. Mesma regra de `ligacaoDoItem`:
 * ligado por variação, a variação manda; sem par não conta.
 */
export function variacoesNoMesmoItem(p: Pick<ProdutoConferivel, "c7_product_id" | "variants">): string | null {
  const vs = lerVariantes(p.variants);
  const reais = variacoesReais(vs);
  const porVariacao = reais.some((r) => texto(vs[r.indice].c7_product_id));
  const pares = new Map<string, string>();
  for (const r of reais) {
    const v = vs[r.indice];
    const pid = texto(v.c7_product_id) ?? (porVariacao ? null : texto(p.c7_product_id));
    if (pid) pares.set(`${normTexto(r.name)}:${normTexto(r.value)}`, `${pid}/${texto(v.c7_variation_id) ?? ""}`);
  }
  if (new Set(pares.values()).size === pares.size) return null;
  return JSON.stringify([...pares].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** O retrato que ainda espera o ok do admin; `null` = nada a conferir nas variações. */
export function variacoesParaConferir(p: Omit<ProdutoConferivel, "c7_preco_revisao" | "c7_link_status">): string | null {
  const retrato = variacoesNoMesmoItem(p);
  return retrato !== null && retrato !== p.c7_variacoes_ok ? retrato : null;
}

/** Ligado à C7, mas nenhum caminho compra pela API até o admin conferir. */
export function ligacaoEmConferencia(p: ProdutoConferivel | null | undefined): boolean {
  return p?.c7_link_status === "ligado" && (ligacaoSuspeita(p.c7_preco_revisao) || variacoesParaConferir(p) !== null);
}
