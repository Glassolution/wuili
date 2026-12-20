// A mesma conta do Mercado Livre pode estar ligada a mais de uma conta Velo
// (cadastro abandonado com outro e-mail, por exemplo). O aviso de venda do ML
// só traz o ID da conta ML, então é preciso escolher qual conta Velo é a dona.

export interface IntegracaoCandidata {
  user_id: string;
  updated_at?: string | null;
  refresh_failed_at?: string | null;
}

/** Conexões vivas primeiro; entre elas, a usada mais recentemente. */
export function ordenarIntegracoes<T extends IntegracaoCandidata>(linhas: T[]): T[] {
  const tempo = (v?: string | null) => (v ? Date.parse(v) || 0 : 0);
  return [...linhas].sort((a, b) => {
    const mortaA = a.refresh_failed_at ? 1 : 0;
    const mortaB = b.refresh_failed_at ? 1 : 0;
    if (mortaA !== mortaB) return mortaA - mortaB;
    return tempo(b.updated_at) - tempo(a.updated_at);
  });
}

/**
 * Dona da venda: a conta Velo que publicou o anúncio vendido. Sem anúncio
 * conhecido (ou anúncio em mais de uma conta), vale a ordem das conexões e,
 * por fim, a conta cujo token funcionou.
 */
export function escolherDonoDaVenda(
  ordenadas: IntegracaoCandidata[],
  donosDoAnuncio: string[],
  contaDoToken: string,
): string {
  const donos = new Set(donosDoAnuncio);
  const dono = ordenadas.find((c) => donos.has(c.user_id));
  return dono?.user_id ?? contaDoToken;
}
