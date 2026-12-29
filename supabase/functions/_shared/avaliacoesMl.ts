// Avaliações reais dos anúncios no Mercado Livre (29/12/2026). Regras puras, com a rede e o
// banco injetados: usadas pela função avaliacoes-ml e testadas em avaliacoesMl.test.ts.
//
// GET /reviews/item/{id} → { paging: { total }, rating_average, rating_levels: { one_star… }, reviews: [{ id }] }
// Resposta em outro formato não vira número: o anúncio fica com `erro` e nada aparece na tela.

const NIVEIS = ["one_star", "two_star", "three_star", "four_star", "five_star"] as const;
/** Quantas avaliações pedir por anúncio: só para reconhecer anúncios com as mesmas avaliações. */
export const AVALIACOES_POR_LEITURA = 20;
/** Tantas recusas (403) sem nenhum acerto = a conta/app não pode ler: para a rodada. */
export const RECUSAS_PARA_PARAR = 10;

export type Leitura = { total: number; media: number | null; digital: string | null };

const inteiro = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export const urlDasAvaliacoes = (itemId: string) =>
  `https://api.mercadolibre.com/reviews/item/${encodeURIComponent(itemId)}?limit=${AVALIACOES_POR_LEITURA}&offset=0`;

/** Lê a resposta do ML. `null` = formato que não dá para confiar. */
export function lerAvaliacoes(corpo: unknown): Leitura | null {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return null;
  const c = corpo as { paging?: { total?: unknown }; rating_average?: unknown; rating_levels?: Record<string, unknown>; reviews?: unknown };
  const niveis = NIVEIS.map((n) => inteiro(c.rating_levels?.[n]));
  const temNiveis = niveis.every((n) => n !== null);
  const soma = temNiveis ? niveis.reduce<number>((a, b) => a + (b ?? 0), 0) : 0;
  const total = soma > 0 ? soma : inteiro(c.paging?.total);
  if (total === null) return null;
  if (total === 0) return { total: 0, media: null, digital: null };
  const media = soma > 0
    ? niveis.reduce<number>((a, b, i) => a + (b ?? 0) * (i + 1), 0) / soma
    : Number(c.rating_average);
  if (!Number.isFinite(media) || media < 1 || media > 5) return null;

  // Poucas avaliações: a lista veio inteira e os ids identificam o conjunto. Muitas: total e
  // distribuição iguais já dizem que é o mesmo conjunto (na dúvida conta uma vez, nunca duas).
  const ids = Array.isArray(c.reviews)
    ? c.reviews.map((r) => (r as { id?: unknown } | null)?.id).filter((id) => id !== undefined && id !== null).map(String).sort()
    : [];
  const digital = ids.length >= total ? `ids:${ids.join(",")}` : `n:${total}|${temNiveis ? niveis.join(",") : media}`;
  return { total, media, digital };
}

export type ItemDaFila = { ml_item_id: string; user_id: string };
export type LinhaLida =
  | { ml_item_id: string; total: number; media: number | null; digital: string | null; lido_em: string; verificado_em: string; erro: null }
  /** Falha: só marca a tentativa; total e média da última leitura boa ficam como estavam. */
  | { ml_item_id: string; verificado_em: string; erro: string };

export async function lerFila(fila: ItemDaFila[], deps: {
  token: (userId: string) => string | null;
  buscar: (url: string, token: string) => Promise<{ status: number; corpo: unknown }>;
  salvar: (l: LinhaLida) => Promise<void>;
  agora: () => number;
  prazo: number;
}) {
  const r = { na_fila: fila.length, lidos: 0, com_avaliacao: 0, sem_leitura: 0, parou: null as null | "prazo" | "limite_ml" | "sem_permissao" };
  const semAcesso = new Set<string>();
  let recusas = 0;
  const falhou = async (id: string, erro: string) => {
    r.sem_leitura++;
    await deps.salvar({ ml_item_id: id, verificado_em: new Date(deps.agora()).toISOString(), erro });
  };
  for (const { ml_item_id: id, user_id: dono } of fila) {
    if (deps.agora() >= deps.prazo) { r.parou = "prazo"; break; }
    const token = deps.token(dono);
    if (!token || semAcesso.has(dono)) { await falhou(id, "sem_token"); continue; }
    const { status, corpo } = await deps.buscar(urlDasAvaliacoes(id), token);
    // Limite do ML: para na hora e volta na próxima rodada, sem marcar o anúncio.
    if (status === 429) { r.parou = "limite_ml"; break; }
    if (status === 401) { semAcesso.add(dono); await falhou(id, "http_401"); continue; }
    if (status < 200 || status >= 300) {
      await falhou(id, `http_${status}`);
      if (status === 403 && ++recusas >= RECUSAS_PARA_PARAR && r.lidos === 0) { r.parou = "sem_permissao"; break; }
      continue;
    }
    const lido = lerAvaliacoes(corpo);
    if (!lido) { await falhou(id, "formato"); continue; }
    const quando = new Date(deps.agora()).toISOString();
    await deps.salvar({ ml_item_id: id, ...lido, lido_em: quando, verificado_em: quando, erro: null });
    r.lidos++;
    if (lido.total > 0) r.com_avaliacao++;
  }
  return r;
}
