// Regras puras da compra pela API da C7 (Etapa 2). Sem rede e sem banco:
// testadas em c7Compra.test.ts (vitest).
import { normTexto, type VarianteVelo } from "./c7Link.ts";
import { ligacaoEmConferencia } from "./c7EmConferencia.ts";
import { variacoesReais } from "./c7Variacao.ts";

/**
 * Uma compra na C7 por ENVIO do Mercado Livre. Carrinho (pack) com várias vendas
 * sai num envio só, com uma etiqueta: vira UMA compra com todos os itens.
 *
 * - chave: 'ml-envio-<shipment_id>'; sem envio, 'ml-pack-<pack_id>'; senão
 *   'ml-pedido-<order_id>'. É a chave única de c7_compras.
 * - idempotencyKey: 'velo-' + chave. Fixa da venda: repetir o POST /pedidos
 *   nunca cobra 2x.
 * - pedidoExterno: o número que o vendedor vê no ML para o carrinho (pack_id);
 *   sem pack, o da venda. A C7 recusa (409 pedido_ja_pago) um 2º pedido com o
 *   mesmo número, então o carrinho inteiro conta como uma venda só para ela.
 */
export function chaveDaCompra(envio: { shipmentId?: string | number | null; packId?: string | number | null; orderIds: Array<string | number> }) {
  const limpo = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
  const shipment = limpo(envio.shipmentId);
  const pack = limpo(envio.packId);
  const pedidos = [...new Set(envio.orderIds.map(limpo).filter(Boolean))].sort();
  if (!shipment && !pack && pedidos.length === 0) throw new Error("venda sem envio, pack ou pedido");
  if (!shipment && !pack && pedidos.length > 1) throw new Error("várias vendas sem envio nem pack em comum");
  const chave = shipment ? `ml-envio-${shipment}` : pack ? `ml-pack-${pack}` : `ml-pedido-${pedidos[0]}`;
  return {
    chave,
    idempotencyKey: `velo-${chave}`.slice(0, 100),
    pedidoExterno: (pack || pedidos[0] || shipment).slice(0, 64),
    envioId: shipment || null,
  };
}

export type ItemDaVenda = {
  /** Item da venda no envio: pedido, anúncio e variação do ML. A escolha do vendedor é guardada por ela. */
  chave?: string;
  ml_order_id: string;
  titulo: string | null;
  quantidade: number;
  /** Produto da API ligado a esta variação/produto (c7_product_id). */
  c7_product_id: string | null;
  /** Opção da API, quando o produto da API tem variações. */
  c7_variation_id: string | null;
  /** Ligação suspeita (c7Suspeita.ts): não compra pela API até o admin conferir. */
  em_conferencia?: boolean;
  /** Ligado à C7, mas sem certeza da variação: o vendedor escolhe na hora de pagar. */
  escolher?: boolean;
  /** A variação saiu da escolha do vendedor (vale só para esta compra). */
  escolhido?: boolean;
  /** Variação vendida, como veio do Mercado Livre. */
  vendida?: string | null;
  /** Produto do catálogo (external_id). */
  produto?: string | null;
  /** Custo unitário conhecido, só para estimar o total quando a C7 está fora do ar. */
  custo?: number | null;
};

export type ItensParaC7 =
  | { ok: true; itens: Array<{ produto_id: string; variacao_id?: string; quantidade: number }> }
  | { ok: false; motivo: "sem_itens" | "ligacao_em_conferencia" | "item_nao_ligado" | "escolher_variacao" | "quantidade_invalida" | "itens_demais"; titulos: string[] };

/**
 * Monta os itens do pedido na C7. Se QUALQUER item do envio não estiver ligado
 * à API, a compra pela API não acontece (não dividimos o envio): o pedido fica
 * com o "Comprar no fornecedor". Itens iguais são somados.
 */
export function itensParaC7(itens: ItemDaVenda[]): ItensParaC7 {
  if (itens.length === 0) return { ok: false, motivo: "sem_itens", titulos: [] };
  const suspeitos = itens.filter((i) => i.em_conferencia);
  if (suspeitos.length > 0) {
    return { ok: false, motivo: "ligacao_em_conferencia", titulos: suspeitos.map((i) => i.titulo ?? i.ml_order_id) };
  }
  const naoLigados = itens.filter((i) => !i.c7_product_id && !i.escolher);
  if (naoLigados.length > 0) {
    return { ok: false, motivo: "item_nao_ligado", titulos: naoLigados.map((i) => i.titulo ?? i.ml_order_id) };
  }
  const aEscolher = itens.filter((i) => i.escolher);
  if (aEscolher.length > 0) {
    return { ok: false, motivo: "escolher_variacao", titulos: aEscolher.map((i) => i.titulo ?? i.ml_order_id) };
  }
  const somados = new Map<string, { produto_id: string; variacao_id?: string; quantidade: number }>();
  for (const i of itens) {
    const q = Number(i.quantidade);
    if (!Number.isInteger(q) || q < 1) return { ok: false, motivo: "quantidade_invalida", titulos: [i.titulo ?? i.ml_order_id] };
    const chave = `${i.c7_product_id}|${i.c7_variation_id ?? ""}`;
    const atual = somados.get(chave);
    if (atual) atual.quantidade += q;
    else somados.set(chave, { produto_id: i.c7_product_id!, ...(i.c7_variation_id ? { variacao_id: i.c7_variation_id } : {}), quantidade: q });
  }
  const lista = [...somados.values()];
  // Limites da API: até 20 itens, quantidade de 1 a 100.
  if (lista.length > 20) return { ok: false, motivo: "itens_demais", titulos: [] };
  if (lista.some((i) => i.quantidade > 100)) return { ok: false, motivo: "quantidade_invalida", titulos: [] };
  return { ok: true, itens: lista };
}

export type DesfechoErroPedido =
  /** A C7 já tem um pedido pago para esta venda (feito no site ou por outra chave): não cobra; o admin confere. */
  | "ja_paga"
  /** Sem estoque na C7: o pedido não sai; a reserva volta e o vendedor é reembolsado. */
  | "sem_estoque"
  /** Carteira da C7 sem saldo: NÃO é culpa do vendedor; fila para e o admin é avisado. */
  | "sem_saldo_c7"
  /** Passou do limite de gasto da chave: fila para até o dia seguinte; admin avisado. */
  | "limite_gasto"
  /** Mesma Idempotency-Key com outro corpo: erro nosso; nada é cobrado; admin confere. */
  | "idempotencia"
  /** Rede, 429, 5xx: tenta de novo com a MESMA chave e o MESMO corpo. */
  | "tentar_de_novo"
  /** Corpo inválido, permissão, produto inexistente: não sai; reserva volta. */
  | "recusado";

/** Classifica o erro do POST /pedidos (ver o OpenAPI da C7). */
export function desfechoDoErro(status: number, codigo: string): DesfechoErroPedido {
  const c = (codigo ?? "").toLowerCase();
  if (status === 0 || status === 429 || status >= 500 || c === "rede" || c === "limite_excedido") return "tentar_de_novo";
  if (c === "pedido_ja_pago" || c === "venda_ja_paga") return "ja_paga";
  if (c === "estoque_insuficiente") return "sem_estoque";
  if (c === "saldo_insuficiente" || status === 402) return "sem_saldo_c7";
  if (c === "limite_gasto_excedido" || status === 422) return "limite_gasto";
  if (status === 409 && c.includes("idempot")) return "idempotencia";
  if (status === 409) return "ja_paga";
  return "recusado";
}

/** FLEX do ML: envio 'self_service'. A C7 cobra R$ 15 a mais. */
export function ehFlex(logisticType: string | null | undefined): boolean {
  return String(logisticType ?? "").toLowerCase() === "self_service";
}

/**
 * Depois do corte do FLEX (14h seg–sex, 12h sáb, domingo sempre) a C7 só
 * despacha no próximo dia útil. Só avisa; nunca bloqueia.
 */
export function depoisDoCorteFlex(agora: Date): boolean {
  const sp = new Date(agora.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const dia = sp.getDay();
  const minutos = sp.getHours() * 60 + sp.getMinutes();
  if (dia === 0) return true;
  if (dia === 6) return minutos >= 12 * 60;
  return minutos >= 14 * 60;
}

/** Quanto falta pagar por PIX: o total menos o saldo positivo (saldo negativo soma). */
export function quantoFalta(total: number, saldo: number): number {
  const falta = Math.round((total - saldo) * 100) / 100;
  return falta > 0 ? falta : 0;
}

/** Produto do catálogo como a compra precisa dele. */
export type ProdutoParaCompra = {
  c7_link_status: string | null;
  c7_product_id: string | null;
  variants: unknown;
  /** Obrigatório de propósito: quem monta uma compra tem que ler esta coluna. */
  c7_preco_revisao: unknown;
  /** Idem (0118): sem ela, produto com variações no mesmo item da C7 segue barrado. */
  c7_variacoes_ok: unknown;
};

const lerVariantes = (raw: unknown): VarianteVelo[] => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
};
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * Produto/opção da API para o item vendido. Nada no chute: produto com 2+
 * variações reais e variação vendida que não casa = sem ligação (o envio fica
 * com o "Comprar no fornecedor"). Ligado por variação: a variação manda; variação
 * sem par na C7 = sem ligação (a C7 não vende). Ligação em conferência (aumento
 * acima de 60% ou variações no mesmo item da C7) = sem ligação: a API não compra.
 */
export function ligacaoDoItem(produto: ProdutoParaCompra | null, variacaoVendida: string | null): { c7_product_id: string; c7_variation_id: string | null } | null {
  if (!produto || produto.c7_link_status !== "ligado" || ligacaoEmConferencia(produto)) return null;
  const vs = lerVariantes(produto.variants);
  const reais = variacoesReais(vs);
  const doProduto = texto(produto.c7_product_id);
  const resultado = (v: VarianteVelo | null) => {
    const pid = texto(v?.c7_product_id) ?? (reais.some((r) => texto(vs[r.indice].c7_product_id)) ? null : doProduto);
    return pid ? { c7_product_id: pid, c7_variation_id: texto(v?.c7_variation_id) } : null;
  };
  if (reais.length === 0) return doProduto ? { c7_product_id: doProduto, c7_variation_id: null } : null;

  const vendida = normTexto(variacaoVendida ?? "");
  if (vendida) {
    // O ML junta atributos com " / " (ex.: "Preto / M"); o catálogo guarda um valor por variação.
    const partes = new Set(String(variacaoVendida ?? "").split("/").map((x) => normTexto(x)).filter(Boolean));
    const achadas = reais.filter((r) => {
      const v = vs[r.indice];
      const valor = normTexto(v.value);
      return valor === vendida || partes.has(valor) || normTexto(v.sku) === vendida || normTexto(`${v.name ?? ""} ${v.value ?? ""}`) === vendida;
    });
    if (achadas.length === 1) return resultado(vs[achadas[0].indice]);
    return null;
  }
  return reais.length === 1 ? resultado(vs[reais[0].indice]) : null;
}

/** Status do envio/venda no ML em que a compra ainda faz sentido. */
export function vendaAindaAtiva(statusVenda: string | null | undefined, statusEnvio: string | null | undefined): boolean {
  const venda = String(statusVenda ?? "").toLowerCase();
  const envio = String(statusEnvio ?? "").toLowerCase();
  if (!["paid", "approved", "partially_paid"].includes(venda)) return false;
  return !["shipped", "delivered", "cancelled", "not_delivered", "lost", "returned"].includes(envio);
}
