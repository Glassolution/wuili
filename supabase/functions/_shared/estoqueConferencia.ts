// Conferência de estoque dos anúncios (ml-sync-stock): o que cada leitura do Mercado Livre
// quer dizer, quando corrigir a quantidade e por que um anúncio não pôde ser conferido.
// stock_synced_at só avança quando o anúncio foi conferido de verdade; quem não pôde ser
// conferido guarda o motivo em estoque_motivo (migration 0133).

export const MOTIVOS_SEM_CONFERENCIA = {
  ml_desconectado: "A conta do Mercado Livre do vendedor está desconectada",
  sem_produto: "O anúncio não tem ligação com um produto do catálogo",
  fora_do_catalogo: "O produto do anúncio não existe mais no catálogo (fornecedor antigo)",
  ml_sem_token: "Não foi possível renovar o acesso ao Mercado Livre nesta rodada",
  ml_sem_acesso: "O anúncio não existe mais ou é de outra conta do Mercado Livre",
  ml_sem_resposta: "O Mercado Livre não respondeu sobre o anúncio",
  ml_recusou: "O Mercado Livre recusou a correção",
  ml_variacoes: "O anúncio tem variações: a Velo pausa sem estoque, mas não muda a quantidade nem reativa",
} as const;
export type MotivoSemConferencia = keyof typeof MOTIVOS_SEM_CONFERENCIA;

type Tentativa = { stock_synced_at?: string | null; estoque_motivo?: string | null; estoque_motivo_em?: string | null };

/** Última vez que a rotina passou pelo anúncio. Conta desconectada não vale: nada foi tentado no Mercado Livre. */
export function ultimaPassagem(p: Tentativa): number {
  const ms = (v?: string | null) => (v ? new Date(v).getTime() || 0 : 0);
  return Math.max(ms(p.stock_synced_at), p.estoque_motivo === "ml_desconectado" ? 0 : ms(p.estoque_motivo_em));
}

export type Leitura =
  | { ok: true; status: string; quantidade: number; temVariacoes: boolean }
  | { ok: false; motivo: "ml_sem_resposta" };

/** Anúncio lido em lote (_shared/mlAnunciosEmLote.ts). Sem corpo, sem status ou sem quantidade = sem resposta. */
export function leituraDoCorpo(corpo: Record<string, unknown> | undefined): Leitura {
  const quantidade = corpo?.available_quantity;
  if (!corpo || typeof corpo.status !== "string" || !corpo.status || typeof quantidade !== "number") return { ok: false, motivo: "ml_sem_resposta" };
  return { ok: true, status: corpo.status, quantidade, temVariacoes: Array.isArray(corpo.variations) && corpo.variations.length > 0 };
}

const estoqueInteiro = (estoque: number) => Math.max(1, Math.floor(estoque));

/**
 * Nova quantidade, ou null quando não é para mexer. Só diminui, e só quando o anúncio oferece mais
 * do que a C7 tem: o vendedor pode ter deixado baixa de propósito. Com variações não mexe: dividir o
 * total igualmente pode vender uma cor que não existe.
 */
export function quantidadeMenor(l: Extract<Leitura, { ok: true }>, estoque: number): number | null {
  const certo = estoqueInteiro(estoque);
  return !l.temVariacoes && l.quantidade > certo ? certo : null;
}

/** Volta ao ar: leva quantidade só se o anúncio ficou zerado (o ML não reativa com zero) ou oferece mais do que existe. */
export function corpoDeReativacao(l: Extract<Leitura, { ok: true }>, estoque: number): Record<string, unknown> {
  const certo = estoqueInteiro(estoque);
  return { status: "active", ...(l.quantidade <= 0 || l.quantidade > certo ? { available_quantity: certo } : {}) };
}

/**
 * Trava contra catálogo zerado por engano: olha só os produtos com anúncio NO AR agora.
 * Antes contava tudo que já estava pausado há tempos e, com 19% do catálogo esgotado,
 * faltava 1% para a rotina inteira parar sozinha. Com poucos produtos a conta não diz nada.
 */
export function quedaEmMassa(produtosNoAr: number, semEstoque: number): boolean {
  return produtosNoAr >= 50 && semEstoque / produtosNoAr > 0.2;
}
