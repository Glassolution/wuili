// Hierarquia de conferência do ml-sync-stock: a fila de cada rodada é ordenada por
// prioridade e, dentro da mesma prioridade, por quem está há mais tempo sem conferência.
// Motivo: o lote por rodada é limitado; vender sem estoque ou abaixo do custo vem antes de tudo.
export const PRIORIDADES = {
  PAUSAR_SEM_ESTOQUE: 1, // produto zerado/inativo e anúncio ainda no ar
  CUSTO_SUBIU: 2, // custo do catálogo maior que o da publicação
  REATIVAR: 3, // voltou o estoque de algo que a Velo pausou
  NUNCA_CONFERIDO: 4, // publicação nunca passou pela conferência
  ROTINA: 5, // conferência de quantidade, do mais antigo para o mais novo
  SEM_PRODUTO: 6, // sem vínculo com o catálogo: só avança o cursor
} as const;

export type PubPrioridade = {
  status: string; paused_reason: string | null; stock_synced_at?: string | null;
  cost_price: number | null; price: number | null; estoque_motivo?: string | null; ligadoPeloTitulo?: boolean;
};
export type ProdutoPrioridade = { is_active: boolean | null; cost_price: number | null };

export function prioridadeDaPublicacao(pub: PubPrioridade, produto: ProdutoPrioridade | undefined, estoque: number): number {
  if (!produto) return PRIORIDADES.SEM_PRODUTO;
  const disponivel = produto.is_active !== false && estoque > 0;
  const pausado = pub.status === "paused";
  if (!disponivel && !pausado) return PRIORIDADES.PAUSAR_SEM_ESTOQUE;
  const custoAntigo = Number(pub.cost_price ?? 0), custoNovo = Number(produto.cost_price ?? 0);
  if (!pub.ligadoPeloTitulo && custoAntigo > 0 && custoNovo > custoAntigo && Number(pub.price ?? 0) > 0) return PRIORIDADES.CUSTO_SUBIU;
  // Com variações a rotina não reativa: fica na conferência normal para não ocupar a frente da fila.
  if (disponivel && pausado && pub.estoque_motivo !== "ml_variacoes" && ["velo_out_of_stock", "assinatura_encerrada"].includes(pub.paused_reason ?? "")) return PRIORIDADES.REATIVAR;
  // Já tentado e sem sucesso entra na rotina; conta que estava desconectada e voltou passa na frente.
  if (!pub.stock_synced_at ? !pub.estoque_motivo || pub.estoque_motivo === "ml_desconectado" : pub.estoque_motivo === "ml_desconectado") return PRIORIDADES.NUNCA_CONFERIDO;
  return PRIORIDADES.ROTINA;
}

/** Ordena sem perder a ordem original (mais antigo primeiro) dentro de cada prioridade. */
export function ordenarPorPrioridade<T>(itens: T[], prioridade: (t: T) => number): T[] {
  return itens.map((t, i) => ({ t, i, p: prioridade(t) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.t);
}
