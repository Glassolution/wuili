// "Ligações para conferir" (29/12/2026): monta, para o admin, cada variação da Velo ao lado
// do produto/opção da C7 a que está ligada, com os dois preços. Sem I/O.
import { type C7Produto, opcoesReais, type VarianteVelo } from "./c7Link.ts";
import { estoqueDaApi } from "./c7Sync.ts";
import { AUMENTO_SUSPEITO_PCT } from "./c7Suspeita.ts";
import { variacoesReais } from "./c7Variacao.ts";

export type LinhaConferencia = {
  /** Valor da variação na Velo ("64GB"); null = produto inteiro. */
  variacao: string | null;
  custo_velo: number | null;
  c7_product_id: string | null;
  opcao: string | null;
  preco_c7: number | null;
  estoque_c7: number | null;
  diferenca_pct: number | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const texto = (v: unknown) => (typeof v === "string" && v ? v : null);

export function compararLigacao(
  p: { cost_price: unknown; c7_product_id: string | null; variants: VarianteVelo[] },
  apis: Map<string, C7Produto>,
): LinhaConferencia[] {
  const linha = (variacao: string | null, custo: number | null, pid: string | null, opcaoId: string | null): LinhaConferencia => {
    const api = pid ? apis.get(pid) : undefined;
    const opcao = api && opcaoId ? opcoesReais(api).find((o) => o.id === opcaoId) : undefined;
    const preco = num(opcao?.preco) ?? num(api?.preco);
    return {
      variacao, custo_velo: custo, c7_product_id: pid, opcao: opcao?.nome ?? null, preco_c7: preco,
      estoque_c7: opcao ? Math.max(0, Math.floor(Number(opcao.estoque ?? 0)) || 0) : api ? estoqueDaApi(api) : null,
      diferenca_pct: custo && preco ? Math.round((preco / custo - 1) * 10_000) / 100 : null,
    };
  };
  const reais = variacoesReais(p.variants);
  if (reais.length === 0) return [linha(null, num(p.cost_price), p.c7_product_id, null)];
  // Mesma regra da compra (ligacaoDoItem): ligado por variação, a variação manda.
  const porVariacao = reais.some((r) => texto(p.variants[r.indice].c7_product_id));
  return reais.map((r) => {
    const v = p.variants[r.indice];
    return linha(r.value, num(v.cost_price) ?? num(p.cost_price), texto(v.c7_product_id) ?? (porVariacao ? null : p.c7_product_id), texto(v.c7_variation_id));
  });
}

/**
 * O que a comparação mostra, sem decidir nada:
 *  - "variacoes_batem": cada variação está perto do preço do seu par; a revisão é da regra
 *    antiga (mais cara da C7 × mais barata da Velo) e sai sozinha na próxima sincronização;
 *  - "um_para_varias": variações da Velo com o mesmo produto da C7 (sem opção);
 *  - "preco_longe": alguma linha está mesmo acima do limite.
 */
export function leituraDaComparacao(linhas: LinhaConferencia[]): "variacoes_batem" | "um_para_varias" | "preco_longe" | null {
  const ligadas = linhas.filter((l) => l.c7_product_id);
  const chaves = ligadas.map((l) => `${l.c7_product_id}|${l.opcao ?? ""}`);
  if (new Set(chaves).size < chaves.length) return "um_para_varias";
  if (ligadas.some((l) => l.diferenca_pct !== null && l.diferenca_pct > AUMENTO_SUSPEITO_PCT)) return "preco_longe";
  return ligadas.length > 1 && ligadas.every((l) => l.diferenca_pct !== null) ? "variacoes_batem" : null;
}
