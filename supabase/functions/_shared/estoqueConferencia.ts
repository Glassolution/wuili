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
} as const;
export type MotivoSemConferencia = keyof typeof MOTIVOS_SEM_CONFERENCIA;

type Tentativa = { stock_synced_at?: string | null; estoque_motivo?: string | null; estoque_motivo_em?: string | null };

/** Última vez que a rotina passou pelo anúncio. Conta desconectada não vale: nada foi tentado no Mercado Livre. */
export function ultimaPassagem(p: Tentativa): number {
  const ms = (v?: string | null) => (v ? new Date(v).getTime() || 0 : 0);
  return Math.max(ms(p.stock_synced_at), p.estoque_motivo === "ml_desconectado" ? 0 : ms(p.estoque_motivo_em));
}

export type Leitura =
  | { ok: true; status: string; quantidade: number; variacoes: Array<{ id: string | number; quantidade: number }> }
  | { ok: false; motivo: "ml_sem_acesso" | "ml_sem_resposta" };

/** Resposta do GET /items?ids=... (até 20 por vez). Item que não veio na resposta conta como sem resposta. */
export function lerAnuncios(ids: string[], resposta: unknown): Map<string, Leitura> {
  const saida = new Map<string, Leitura>(ids.map((id) => [id, { ok: false, motivo: "ml_sem_resposta" }]));
  if (!Array.isArray(resposta)) return saida;
  resposta.forEach((linha, i) => {
    const l = linha as { code?: number; body?: Record<string, unknown> } | null;
    // No erro o ML nem sempre repete o número do anúncio: a ordem da resposta é a do pedido.
    const id = String(l?.body?.id ?? ids[i] ?? "");
    if (!saida.has(id)) return;
    if (l?.code === 403 || l?.code === 404) { saida.set(id, { ok: false, motivo: "ml_sem_acesso" }); return; }
    if (l?.code !== 200 || typeof l.body?.status !== "string") return;
    const variacoes = Array.isArray(l.body.variations) ? l.body.variations as Array<{ id?: string | number; available_quantity?: number }> : [];
    saida.set(id, {
      ok: true, status: l.body.status, quantidade: Number(l.body.available_quantity ?? 0),
      variacoes: variacoes.filter((v) => v?.id != null).map((v) => ({ id: v.id!, quantidade: Number(v.available_quantity ?? 0) })),
    });
  });
  return saida;
}

/** Nunca oferecer mais do que o fornecedor tem; para menos, só vale corrigir quando a diferença é grande. */
const destoa = (noMl: number, certo: number) => noMl > certo || noMl * 2 < certo;

/** Corpo do PUT que acerta a quantidade, ou null quando o Mercado Livre já está bom. */
export function ajusteDeQuantidade(l: Extract<Leitura, { ok: true }>, estoque: number): Record<string, unknown> | null {
  const total = Math.max(1, Math.floor(estoque));
  if (l.variacoes.length === 0) return destoa(l.quantidade, total) ? { available_quantity: total } : null;
  const cada = Math.max(1, Math.floor(total / l.variacoes.length));
  if (!l.variacoes.some((v) => destoa(v.quantidade, cada))) return null;
  return { variations: l.variacoes.map((v) => ({ id: v.id, available_quantity: cada })) };
}

/**
 * Trava contra catálogo zerado por engano: olha só os produtos com anúncio NO AR agora.
 * Antes contava tudo que já estava pausado há tempos e, com 19% do catálogo esgotado,
 * faltava 1% para a rotina inteira parar sozinha. Com poucos produtos a conta não diz nada.
 */
export function quedaEmMassa(produtosNoAr: number, semEstoque: number): boolean {
  return produtosNoAr >= 50 && semEstoque / produtosNoAr > 0.2;
}
