/**
 * Ordem padrão do catálogo: `ranking_score`, a nota diária feita com vendas reais da Velo
 * (migration 0114, função recalcular_ranking_catalogo).
 *
 * Enquanto a coluna não existir no banco, cai na ordem antiga (`orders_count`) em vez de
 * deixar o catálogo vazio.
 */
export type ColunaDeOrdem = "ranking_score" | "orders_count";

let semRanking = false;

const colunaNaoExiste = (erro: { code?: string; message?: string } | null | undefined) =>
  erro?.code === "42703" && /ranking_score/.test(erro.message ?? "");

export async function comOrdemDoCatalogo<R extends { error: { code?: string; message?: string } | null }>(
  consultar: (coluna: ColunaDeOrdem) => PromiseLike<R>,
): Promise<R> {
  if (!semRanking) {
    const resposta = await consultar("ranking_score");
    if (!colunaNaoExiste(resposta.error)) return resposta;
    semRanking = true;
  }
  return consultar("orders_count");
}

export const reiniciarOrdemDoCatalogo = () => {
  semRanking = false;
};
