/**
 * Números que o cartão e a página do produto podem mostrar (29/12/2026, pedido do dono).
 * Só dado real: abaixo do mínimo, `null` e a tela não mostra nada. Nunca estimar.
 */
export const MINIMO_DE_VENDAS = 100;
export const MINIMO_DE_AVALIACOES = 5;

/** Média e total das avaliações dos anúncios da Velo no Mercado Livre (useAvaliacoesMl). */
export type Avaliacao = { media: number; total: number };

/** Vendas reais da Velo, arredondadas para baixo em centenas: 100+, 200+ … 1 mil+, 2 mil+. */
export const textoDeVendas = (unidades: number | null | undefined): string | null => {
  if (typeof unidades !== "number" || !(unidades >= MINIMO_DE_VENDAS)) return null;
  const faixa = unidades >= 1000 ? `${Math.floor(unidades / 1000).toLocaleString("pt-BR")} mil` : `${Math.floor(unidades / 100) * 100}`;
  return `${faixa}+ vendas na Velo`;
};

/** "4,6 (38 avaliações no Mercado Livre)", sem a estrela, que é desenhada pela tela. */
export const textoDeAvaliacao = (a: Avaliacao | null | undefined): string | null =>
  a && a.total >= MINIMO_DE_AVALIACOES && a.media >= 1 && a.media <= 5
    ? `${a.media.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} (${a.total.toLocaleString("pt-BR")} avaliações no Mercado Livre)`
    : null;
