// O Mercado Livre recusou o aumento de preço: o anúncio continua no ar e o vendedor recebe o custo novo e um preço sugerido.
export const HORAS_PARA_TENTAR_DE_NOVO = 24;

const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;

/** Mesma proporção custo/preço que a pessoa já usava. */
export const precoSugerido = (precoAtual: number, custoAntigo: number, custoNovo: number) =>
  Math.round((precoAtual * custoNovo / custoAntigo) * 100) / 100;

/** Recusa de verdade (400, 409, 422…). Fora do ar, limite de chamadas ou token não é recusa: tenta na próxima rodada. */
export function mlRecusouOPreco(erro?: string): boolean {
  const status = Number(/^HTTP (\d{3})/.exec(erro ?? "")?.[1] ?? 0);
  return status >= 400 && status < 500 && ![401, 403, 404, 408, 429].includes(status);
}

export type RecusaAnterior = { preco_recusado_em?: string | null; preco_recusado_custo?: number | null };

/** O mesmo custo já foi recusado há pouco: não insiste a cada hora. */
export function recusaRecente(pub: RecusaAnterior, custoNovo: number, agora = Date.now()): boolean {
  if (!pub.preco_recusado_em || Number(pub.preco_recusado_custo) !== custoNovo) return false;
  return agora - Date.parse(pub.preco_recusado_em) < HORAS_PARA_TENTAR_DE_NOVO * 3600_000;
}

export function avisoPrecoRecusado(p: { userId: string; pubId: string; produto: string; custoAntigo: number; custoNovo: number; preco: number; sugerido: number; pausado?: boolean }) {
  return {
    user_id: p.userId,
    type: "product_price_refused",
    title: "Ajuste o preço do seu anúncio",
    message: `O custo de "${p.produto}" subiu de ${brl(p.custoAntigo)} para ${brl(p.custoNovo)} e o Mercado Livre não aceitou o novo preço. ` +
      `O anúncio continua ${p.pausado ? "pausado" : "no ar"} por ${brl(p.preco)}. Preço sugerido para manter a sua margem: ${brl(p.sugerido)}. Toque para ajustar.`,
    action_url: `/dashboard/publicacoes/${p.pubId}`,
  };
}
