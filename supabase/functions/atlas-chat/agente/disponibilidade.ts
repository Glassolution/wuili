/** Independent of the rollout flag: old cards and invented tool calls cannot reactivate. */
export const ORIENTACAO_REATIVACAO = "Por enquanto, a reativação é feita no Mercado Livre, em Vendas > Anúncios.";

export function recusaDaAcao(acao: string): string | null {
  return acao === "reativar_anuncio" ? ORIENTACAO_REATIVACAO : null;
}