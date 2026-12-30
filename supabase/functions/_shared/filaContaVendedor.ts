// Fila "conta do Mercado Livre ainda não podia vender". Regras do dono (29/12/2026):
// - só quem tem plano hoje, dentro do limite de anúncios do plano;
// - pedidos dos últimos 30 dias saem sozinhos, com preço e estoque atuais;
// - mais antigos não são publicados: a pessoa é avisada para revisar e publicar;
// - sem plano: não publica nem avisa, fica guardado.
import { listarOpcoesDaFornecedora, opcaoTemEstoque } from './supplierOptions.ts'

export const DIAS_PARA_PUBLICAR_SOZINHO = 30

export type ItemDaFila = {
  id: string; user_id: string; product_id: string | null; title: string | null
  created_at: string; retomar_em: string | null; seller_ready_at: string | null
}
export type ProdutoAtual = {
  id: string; external_id: string | null; title?: string | null
  is_active: boolean | null; is_blocked: boolean | null
  stock_quantity: number | null; cost_price: number | null; variants: unknown
}

export const produtoDisponivel = (p?: ProdutoAtual | null): p is ProdutoAtual =>
  Boolean(p && p.is_active && !p.is_blocked && Number(p.stock_quantity) > 0)

export const ehRecente = (criadoEm: string, agora = Date.now()) =>
  agora - Date.parse(criadoEm) <= DIAS_PARA_PUBLICAR_SOZINHO * 864e5

/** Separa a fila. Sem plano não aparece em nenhuma das duas listas. */
export function separarFila<T extends ItemDaFila>(itens: T[], comPlano: Set<string>, agora = Date.now(), ignorarEspera = false) {
  const publicar: T[] = []
  const revisar: T[] = []
  for (const i of itens) {
    if (!comPlano.has(i.user_id)) continue
    if (!ehRecente(i.created_at, agora)) revisar.push(i)
    else if (ignorarEspera || !i.retomar_em || Date.parse(i.retomar_em) <= agora) publicar.push(i)
  }
  // Quem foi conferido há mais tempo (ou nunca) vem primeiro: a fila sempre anda.
  const vez = (i: T) => (i.seller_ready_at ? Date.parse(i.seller_ready_at) : 0)
  publicar.sort((a, b) => vez(a) - vez(b) || Date.parse(a.created_at) - Date.parse(b.created_at))
  return { publicar, revisar }
}

const reais = (n: number) => Math.round(n * 100) / 100

export type ProdutoAtualizado =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo do ml-publish, formato varia por produto
  | { ok: true; product: Record<string, any>; anuncios: number }
  | { ok: false; motivo: 'indisponivel' | 'sem_margem' }

/**
 * Preço e estoque de hoje no anúncio guardado. Mesma regra da sincronização:
 * custo que subiu sobe o preço na mesma proporção; custo que caiu não mexe no
 * preço que a pessoa escolheu.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo do ml-publish, formato varia por produto
export function atualizarProduto(guardado: Record<string, any>, atual?: ProdutoAtual | null): ProdutoAtualizado {
  if (!produtoDisponivel(atual)) return { ok: false, motivo: 'indisponivel' }
  const custo = Number(atual.cost_price)
  if (!(custo > 0)) return { ok: false, motivo: 'indisponivel' }
  const antigo = Number(guardado.cost_price)
  const fator = antigo > 0 && custo > antigo ? custo / antigo : 1
  const estoque = Math.floor(Number(atual.stock_quantity))
  const opcoes = listarOpcoesDaFornecedora(atual.variants, custo)
  const base = { ...guardado, cost_price: custo, available_quantity: estoque, price: reais(Number(guardado.price) * fator) }

  if (Array.isArray(guardado.selected_options) && guardado.selected_options.length > 0) {
    const vivas = guardado.selected_options.flatMap((e: { chave: string; preco: number }) => {
      const opcao = opcoes.find((o) => o.chave === e?.chave)
      return opcao && opcaoTemEstoque(opcao) ? [{ chave: e.chave, preco: reais(Number(e.preco) * fator), custo: opcao.custo }] : []
    })
    if (vivas.length === 0) return { ok: false, motivo: 'indisponivel' }
    if (vivas.some((o) => !(o.preco > o.custo))) return { ok: false, motivo: 'sem_margem' }
    return { ok: true, product: { ...base, selected_options: vivas.map(({ chave, preco }) => ({ chave, preco })) }, anuncios: vivas.length }
  }

  const comEstoque = opcoes.filter(opcaoTemEstoque)
  if (opcoes.length > 0 && comEstoque.length === 0) return { ok: false, motivo: 'indisponivel' }
  const maiorCusto = Math.max(custo, ...comEstoque.map((o) => o.custo))
  if (!(base.price > maiorCusto)) return { ok: false, motivo: 'sem_margem' }
  return { ok: true, product: base, anuncios: Math.max(1, comEstoque.length) }
}

/** Um aviso por vendedor, mesmo com vários anúncios guardados. */
export function avisoParaRevisar(userId: string, itens: Array<Pick<ItemDaFila, 'id' | 'product_id' | 'title'>>) {
  const nomes = itens.slice(0, 3).map((i) => `"${(i.title ?? 'Produto').trim()}"`).join(', ')
  const resto = itens.length > 3 ? ` e mais ${itens.length - 3}` : ''
  const um = itens.length === 1
  return {
    user_id: userId,
    type: 'ml_publication_review',
    title: um ? 'Revise e publique seu anúncio guardado' : `Revise e publique seus ${itens.length} anúncios guardados`,
    message: `${nomes}${resto}: ${um ? 'este anúncio ficou guardado' : 'estes anúncios ficaram guardados'} enquanto sua conta do Mercado Livre não podia vender. ` +
      'Como o preço e o estoque podem ter mudado, não publicamos sozinhos. Abra o produto no catálogo, confira e toque em publicar.',
    action_url: um && itens[0].product_id ? `/dashboard/catalogo/${itens[0].product_id}` : '/dashboard/catalogo',
    metadata: { pending_publication_ids: itens.map((i) => i.id) },
  }
}
