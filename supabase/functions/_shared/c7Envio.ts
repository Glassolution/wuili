// Monta os envios do Mercado Livre para a compra pela API da C7 (Etapa 2).
// Um envio = todas as vendas com o mesmo shipment_id (carrinho/pack sai junto,
// com uma etiqueta). Lê só o banco: orders.raw (pedido + envio do ML),
// user_publications (anúncio → produto e variação), catalog_products (ligação
// com a API) e dropship_orders (etiqueta já guardada, link assinado de 1 ano).
import { prazoDoEnvio } from "./c7Lote.ts";
import { situacaoDaVenda, type SituacaoMl } from "./c7Reembolso.ts";
import { chaveDaCompra, ehFlex, type ItemDaVenda, itensParaC7, ligacaoDoItem, type ProdutoParaCompra, vendaAindaAtiva } from "./c7Compra.ts";
import { variacoesParaConferir } from "./c7EmConferencia.ts";
import { custoDoItem, type EscolhaC7, escolhasDe, escolhaVale } from "./c7Escolha.ts";
import { ligacaoSuspeita } from "./c7Suspeita.ts";
import { idsApiDoProduto } from "./c7Variacao.ts";
import { codigosDoItem, type LigacaoVelo, vendaDaVelo, VendaSemResposta } from "./vendaDaVelo.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;
// deno-lint-ignore no-explicit-any -- pedido cru do Mercado Livre
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type MlRaw = any;

type LinhaPedido = {
  id: string;
  user_id: string;
  ml_order_id: string | null;
  shipment_id: string | null;
  status: string | null;
  buyer_name: string | null;
  product_title: string | null;
  catalog_product_id?: string | null;
  quantity: number | null;
  raw: MlRaw;
};

export type Envio = {
  chave: string;
  idempotencyKey: string;
  pedidoExterno: string;
  envioId: string | null;
  packId: string | null;
  userId: string;
  mlOrderIds: string[];
  dropshipIds: string[];
  clienteNome: string | null;
  flex: boolean;
  etiquetaUrl: string | null;
  ativa: boolean;
  itens: ItemDaVenda[];
  /** null = dá para comprar pela API; senão o motivo de não dar. */
  motivo: null | "escolher_variacao" | "ligacao_em_conferencia" | "item_nao_ligado" | "sem_itens" | "quantidade_invalida" | "itens_demais" | "venda_encerrada" | "sem_envio";
  titulosSemLigacao: string[];
  itensC7: Array<{ produto_id: string; variacao_id?: string; quantidade: number }>;
  /** Produtos do envio que não são da Velo (o vendedor manda por conta dele). */
  itensDeFora: number;
  /** Produtos do catálogo dos itens, por external_id (para montar as opções da escolha). */
  produtos: Map<string, ProdutoDoEnvio>;
  /** Escolhas válidas usadas nesta montagem: é o que a compra guarda. */
  escolhas: Record<string, EscolhaC7>;
};
export type ProdutoDoEnvio = ProdutoParaCompra & { id: string; external_id: string; cost_price?: number | null };

const COLUNAS = "id,user_id,ml_order_id,shipment_id,status,buyer_name,product_title,catalog_product_id,quantity,raw";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));

/** Leitura que não respondeu nunca vira "sem ligação": a fila soltaria o dinheiro de uma compra boa. */
function lido<T>(r: { data: T | null; error?: { message: string } | null }): T | null {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** Pedidos do ML que o usuário pode ver (os dele e os do mesmo seller do ML, como a tela de pedidos). */
export async function sellersDoUsuario(supa: Supa, userId: string): Promise<string[]> {
  const data = lido(await supa.from("user_integrations").select("ml_user_id").eq("user_id", userId).eq("platform", "mercadolivre"));
  return [...new Set(((data ?? []) as Array<{ ml_user_id: unknown }>).map((r) => txt(r.ml_user_id)).filter((x): x is string => !!x))];
}

export function filtroDono(userId: string, sellers: string[]) {
  return sellers.length > 0 ? `user_id.eq.${userId},ml_user_id.in.(${sellers.join(",")})` : `user_id.eq.${userId}`;
}

/**
 * Envios das vendas pedidas (com as outras vendas do mesmo envio), só de pedidos
 * que o usuário pode ver. Devolve um mapa ml_order_id → Envio.
 * `escolhasNovas`: escolha de variação que o vendedor acabou de fazer (ainda não gravada).
 */
export async function carregarEnvios(supa: Supa, userId: string, mlOrderIds: string[], escolhasNovas: Record<string, EscolhaC7> = {}): Promise<Map<string, Envio>> {
  const ids = [...new Set(mlOrderIds.map(String).filter(Boolean))].slice(0, 300);
  const out = new Map<string, Envio>();
  if (ids.length === 0) return out;
  const sellers = await sellersDoUsuario(supa, userId);
  const dono = filtroDono(userId, sellers);

  const { data: base, error } = await supa.from("orders").select(COLUNAS).eq("platform", "mercadolivre").or(dono).in("ml_order_id", ids);
  if (error) throw new Error(error.message);
  const linhas = new Map<string, LinhaPedido>();
  for (const l of (base ?? []) as LinhaPedido[]) if (l.ml_order_id) linhas.set(l.ml_order_id, l);

  // As outras vendas do mesmo envio (carrinho).
  const envios = [...new Set([...linhas.values()].map((l) => txt(l.shipment_id ?? l.raw?.shipping?.id)).filter((x): x is string => !!x))];
  if (envios.length > 0) {
    const irmas = lido(await supa.from("orders").select(COLUNAS).eq("platform", "mercadolivre").not("da_velo", "is", false).or(dono).in("shipment_id", envios));
    for (const l of (irmas ?? []) as LinhaPedido[]) if (l.ml_order_id) linhas.set(l.ml_order_id, l);
  }

  // Anúncio → produto do catálogo.
  const porItem = new Map<string, { catalog_product_id: string | null; variation_value: string | null }>();
  const itensMl = new Set<string>();
  for (const l of linhas.values()) for (const oi of (l.raw?.order_items ?? []) as MlRaw[]) if (oi?.item?.id) itensMl.add(String(oi.item.id));
  if (itensMl.size > 0) {
    const pubs = lido(await supa.from("user_publications").select("ml_item_id,catalog_product_id,variation_value,user_id")
      .in("ml_item_id", [...itensMl]));
    for (const p of (pubs ?? []) as Array<{ ml_item_id: string; catalog_product_id: string | null; variation_value: string | null }>) {
      if (!porItem.has(String(p.ml_item_id))) porItem.set(String(p.ml_item_id), p);
    }
  }
  // Anúncio que não saiu da Velo: o produto vem do SKU, do código de barras ou do título (a mesma
  // regra que decide se a venda é da Velo).
  const semAnuncio: Array<{ chave: string; item_id: string | null; codigos: string[]; titulo: string | null }> = [];
  for (const l of linhas.values()) {
    ((l.raw?.order_items ?? []) as MlRaw[]).forEach((oi, i) => {
      const id = oi?.item?.id ? String(oi.item.id) : null;
      if (id && porItem.get(id)?.catalog_product_id) return;
      semAnuncio.push({ chave: `${l.ml_order_id}:${i}`, item_id: id, codigos: codigosDoItem(oi), titulo: txt(oi?.item?.title) });
    });
  }
  const porRegra = new Map<string, LigacaoVelo>();
  if (semAnuncio.length > 0) {
    const achados = lido(await supa.rpc("vendas_da_velo", { p_itens: semAnuncio })) as Array<{ chave: string } & LigacaoVelo> | null;
    for (const a of achados ?? []) porRegra.set(a.chave, a);
  }
  const idsCat = [...new Set([
    ...[...porItem.values()].map((p) => p.catalog_product_id),
    ...[...porRegra.values()].map((a) => a.catalog_product_id),
    ...(semAnuncio.length > 0 ? [...linhas.values()].map((l) => l.catalog_product_id ?? null) : []),
  ].filter((x): x is string => !!x))];
  const produtos = new Map<string, ProdutoDoEnvio>();
  const uuids = idsCat.filter((x) => UUID.test(x));
  const externos = idsCat.filter((x) => !UUID.test(x));
  const colunasCat = "id,external_id,c7_link_status,c7_product_id,variants,c7_preco_revisao,c7_variacoes_ok,cost_price";
  if (uuids.length > 0) {
    for (const p of (lido(await supa.from("catalog_products").select(colunasCat).in("id", uuids)) ?? []) as ProdutoDoEnvio[]) produtos.set(p.id, p);
  }
  if (externos.length > 0) {
    for (const p of (lido(await supa.from("catalog_products").select(colunasCat).in("external_id", externos)) ?? []) as ProdutoDoEnvio[]) produtos.set(p.external_id, p);
  }

  // Etiquetas e ids da fila do bot.
  const etiquetas = new Map<string, { id: string; url: string | null }>();
  {
    const data = lido(await supa.from("dropship_orders").select("id,ml_order_id,etiqueta_ml_url").in("ml_order_id", [...linhas.keys()]));
    for (const d of (data ?? []) as Array<{ id: string; ml_order_id: string; etiqueta_ml_url: string | null }>) {
      etiquetas.set(d.ml_order_id, { id: d.id, url: d.etiqueta_ml_url });
    }
  }

  // Agrupa por envio (sem envio: pack; senão a venda sozinha).
  const grupos = new Map<string, LinhaPedido[]>();
  for (const l of linhas.values()) {
    const chave = txt(l.shipment_id ?? l.raw?.shipping?.id) ? `e:${txt(l.shipment_id ?? l.raw?.shipping?.id)}`
      : txt(l.raw?.pack_id) ? `p:${txt(l.raw.pack_id)}` : `o:${l.ml_order_id}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }

  const chaveDoGrupo = (grupo: LinhaPedido[]) => chaveDaCompra({
    shipmentId: txt(grupo[0].shipment_id ?? grupo[0].raw?.shipping?.id),
    packId: txt(grupo[0].raw?.pack_id),
    orderIds: grupo.map((g) => g.ml_order_id!).sort(),
  });
  // Variações que o vendedor já escolheu: valem só para a compra daquele envio.
  const guardadas = new Map<string, Record<string, EscolhaC7>>();
  const feitas = lido(await supa.from("c7_compras").select("chave_envio,escolhas").in("chave_envio", [...grupos.values()].map((g) => chaveDoGrupo(g).chave)));
  for (const c of (feitas ?? []) as Array<{ chave_envio: string; escolhas: unknown }>) guardadas.set(c.chave_envio, escolhasDe(c.escolhas));

  for (const grupo of grupos.values()) {
    const primeiro = grupo[0];
    const pack = txt(primeiro.raw?.pack_id);
    const ordem = grupo.map((g) => g.ml_order_id!).sort();
    const k = chaveDoGrupo(grupo);
    const escolhas = { ...(guardadas.get(k.chave) ?? {}), ...escolhasNovas };
    const usadas: Record<string, EscolhaC7> = {};
    const doEnvio = new Map<string, ProdutoDoEnvio>();

    const itens: ItemDaVenda[] = [];
    for (const l of grupo) {
      const ois = (l.raw?.order_items ?? []) as MlRaw[];
      for (const [n, oi] of ois.entries()) {
        const mlItem = oi?.item?.id ? String(oi.item.id) : null;
        const pub = mlItem ? porItem.get(mlItem) : undefined;
        const regra = porRegra.get(`${l.ml_order_id}:${n}`);
        // Pedido com um item só pode usar a ligação guardada no próprio pedido.
        const doPedido = ois.length === 1 ? l.catalog_product_id : null;
        const idProduto = pub?.catalog_product_id ?? regra?.catalog_product_id ?? doPedido ?? null;
        const prod = idProduto ? produtos.get(idProduto) ?? null : null;
        // Sem anúncio da Velo nem código igual, o vendedor confirma o produto.
        const certo = !!pub?.catalog_product_id || (!!regra?.catalog_product_id && regra.motivo !== "titulo");
        const vendida = Array.isArray(oi?.item?.variation_attributes)
          ? oi.item.variation_attributes.map((a: MlRaw) => a?.value_name).filter(Boolean).join(" / ")
          : null;
        const variacao = vendida || pub?.variation_value || null;
        const chave = `${l.ml_order_id}:${mlItem ?? n}:${txt(oi?.item?.variation_id) ?? ""}`;
        const suspeita = prod?.c7_link_status === "ligado" && ligacaoSuspeita(prod.c7_preco_revisao);
        const podeEscolher = !!prod && prod.c7_link_status === "ligado" && !suspeita && idsApiDoProduto(prod.c7_product_id, prod.variants).length > 0;
        const escolhida = podeEscolher && escolhaVale(escolhas[chave], prod) ? escolhas[chave] : null;
        const direta = certo && podeEscolher && variacoesParaConferir(prod) === null
          ? ligacaoDoItem(prod, variacao) ?? codigosDoItem(oi).map((c) => ligacaoDoItem(prod, c)).find((x) => !!x) ?? null
          : null;
        const lig = escolhida ?? direta;
        if (escolhida) usadas[chave] = escolhida;
        if (prod) doEnvio.set(prod.external_id, prod);
        itens.push({
          chave,
          ml_order_id: l.ml_order_id!,
          titulo: String(oi?.item?.title ?? l.product_title ?? "Produto"),
          quantidade: Number(oi?.quantity ?? 1),
          c7_product_id: lig?.c7_product_id ?? null,
          c7_variation_id: lig?.c7_variation_id ?? null,
          vendida: variacao,
          produto: prod?.external_id ?? null,
          custo: escolhida?.preco ?? custoDoItem(prod, lig),
          ...(suspeita ? { em_conferencia: true } : {}),
          ...(podeEscolher && !lig ? { escolher: true } : {}),
          ...(escolhida ? { escolhido: true } : {}),
        });
      }
    }
    const r = itensParaC7(itens);
    const ativa = grupo.every((g) => vendaAindaAtiva(g.raw?.status ?? g.status, g.raw?.shipping?.status));
    const etiqueta = grupo.map((g) => etiquetas.get(g.ml_order_id!)?.url).find((u) => !!u) ?? null;
    const envio: Envio = {
      chave: k.chave,
      idempotencyKey: k.idempotencyKey,
      pedidoExterno: k.pedidoExterno,
      envioId: k.envioId,
      packId: pack,
      userId: primeiro.user_id,
      mlOrderIds: ordem,
      dropshipIds: grupo.map((g) => etiquetas.get(g.ml_order_id!)?.id).filter((x): x is string => !!x),
      clienteNome: txt(primeiro.buyer_name),
      flex: ehFlex(primeiro.raw?.shipping?.logistic_type),
      etiquetaUrl: etiqueta,
      ativa,
      itens,
      // Venda encerrada não pede escolha: não há mais o que pagar.
      motivo: !r.ok && !(r.motivo === "escolher_variacao" && !ativa) ? r.motivo : !ativa ? "venda_encerrada" : null,
      titulosSemLigacao: !r.ok ? r.titulos : [],
      itensC7: r.ok ? r.itens : [],
      itensDeFora: grupo.reduce((s, g) => s + Number(g.raw?.velo_itens_de_fora ?? 0), 0),
      produtos: doEnvio,
      escolhas: usadas,
    };
    for (const id of ordem) out.set(id, envio);
  }
  return out;
}

/** Corpo do POST /pedidos (e da cotação) do envio. */
export function corpoDoPedido(e: Envio) {
  return {
    marketplace: "mercadolivre" as const,
    pedido_externo: e.pedidoExterno,
    ...(e.envioId ? { envio_id: e.envioId } : {}),
    flex: e.flex,
    ...(e.clienteNome ? { cliente_nome: e.clienteNome.slice(0, 120) } : {}),
    ...(e.etiquetaUrl ? { etiqueta_url: e.etiquetaUrl } : {}),
    itens: e.itensC7,
  };
}

/**
 * Confere no ML, na hora, se todas as vendas do envio seguem pagas e o envio
 * não saiu nem foi cancelado; e se é FLEX. Sem token ou com o ML fora,
 * devolve `conferido: false` (quem chama não compra às cegas).
 */
export async function conferirNoMl(supa: Supa, e: Envio): Promise<{
  conferido: boolean;
  ativa: boolean;
  flex: boolean;
  prazo: string | null;
  motivo?: string;
  /** Produtos do mesmo pacote que não são da Velo. */
  fora?: number;
  /** Vendas da Velo do mesmo pacote que ainda não chegaram: comprar agora deixaria produto de fora. */
  faltam?: string[];
}> {
  const { getMlAccessToken } = await import("./mlShippingLabel.ts");
  const { mlFetch } = await import("./mlClient.ts");
  const token = await getMlAccessToken(supa, e.userId);
  if (!token) return { conferido: false, ativa: false, flex: e.flex, prazo: null, motivo: "sem_token_ml" };
  const h = { Authorization: `Bearer ${token}` };
  let statusEnvio: string | null = null;
  let flex = e.flex;
  let prazo: string | null = null;
  if (e.envioId) {
    const r = await mlFetch(`https://api.mercadolibre.com/shipments/${encodeURIComponent(e.envioId)}`, { headers: h });
    if (!r.ok) return { conferido: false, ativa: false, flex, prazo, motivo: `envio_http_${r.status}` };
    const s = await r.json().catch(() => null) as { status?: string; logistic_type?: string; logistic?: { type?: string } } | null;
    statusEnvio = s?.status ?? null;
    flex = ehFlex(s?.logistic_type ?? s?.logistic?.type ?? null);
    prazo = prazoDoEnvio(s);
  }
  for (const id of e.mlOrderIds) {
    const r = await mlFetch(`https://api.mercadolibre.com/orders/${encodeURIComponent(id)}`, { headers: h });
    if (!r.ok) return { conferido: false, ativa: false, flex, prazo, motivo: `venda_http_${r.status}` };
    const o = await r.json().catch(() => null) as { status?: string } | null;
    if (!vendaAindaAtiva(o?.status ?? null, statusEnvio)) return { conferido: true, ativa: false, flex, prazo, motivo: "venda_encerrada" };
  }
  const pacote = await conferirPacote(supa, e, token);
  if (!pacote) return { conferido: false, ativa: false, flex, prazo, motivo: "pack_sem_resposta" };
  return { conferido: true, ativa: true, flex, prazo, ...pacote };
}

/**
 * Carrinho: confere no ML se todas as vendas do pacote estão aqui. A que falta e é da Velo vai para a
 * fila de entrada (o pagamento espera por ela); a de fora só é contada. `null` = o ML não respondeu.
 */
async function conferirPacote(supa: Supa, e: Envio, token: string): Promise<{ fora: number; faltam: string[] } | null> {
  const fora = e.itensDeFora;
  if (!e.packId) return { fora, faltam: [] };
  const { mlFetch } = await import("./mlClient.ts");
  const h = { Authorization: `Bearer ${token}` };
  const r = await mlFetch(`https://api.mercadolibre.com/packs/${encodeURIComponent(e.packId)}`, { headers: h });
  if (!r.ok) {
    await r.text().catch(() => "");
    // 4xx: o ML não abre este pacote. Segue com as vendas que a Velo tem, como sempre foi.
    return r.status === 429 || r.status >= 500 ? null : { fora, faltam: [] };
  }
  const pacote = await r.json().catch(() => null) as { orders?: Array<{ id?: number | string }> } | null;
  const outras = [...new Set((pacote?.orders ?? []).map((o) => txt(o?.id)).filter((x): x is string => !!x))].filter((id) => !e.mlOrderIds.includes(id));
  let deFora = 0;
  const faltam: string[] = [];
  for (const id of outras) {
    const o = await mlFetch(`https://api.mercadolibre.com/orders/${encodeURIComponent(id)}`, { headers: h });
    if (!o.ok) return null;
    const venda = await o.json().catch(() => null) as MlRaw;
    if (!venda) return null;
    if (!vendaAindaAtiva(venda.status, null)) continue;
    // Mesmo carrinho, outro envio: tem etiqueta e compra próprias.
    if (e.envioId && txt(venda.shipping?.id) && txt(venda.shipping?.id) !== e.envioId) continue;
    let daVelo: unknown;
    try {
      daVelo = await vendaDaVelo(supa, { venda, mlOrderId: id, existente: null, token, buscar: mlFetch });
    } catch (erro) {
      if (erro instanceof VendaSemResposta) return null;
      throw erro;
    }
    if (!daVelo) {
      deFora += Math.max(1, (venda.order_items ?? []).length);
      continue;
    }
    faltam.push(id);
    const { enqueue } = await import("./mlWebhookQueue.ts");
    await enqueue(supa, { topic: "orders_v2", resource: `/orders/${id}`, user_id: venda.seller?.id ?? null }, "c7-compra-pacote");
  }
  return { fora: fora + deFora, faltam };
}

/**
 * Situação de cada venda do envio no ML, na hora (cancelada/reembolsada e quando).
 * Sem token ou com o ML fora devolve null: quem chama não decide às cegas.
 */
export async function situacoesNoMl(supa: Supa, e: Envio): Promise<Array<{ ml_order_id: string; situacao: SituacaoMl; mudou_em: string | null; status: string | null }> | null> {
  const { getMlAccessToken } = await import("./mlShippingLabel.ts");
  const { mlFetch } = await import("./mlClient.ts");
  const token = await getMlAccessToken(supa, e.userId);
  if (!token) return null;
  const out: Array<{ ml_order_id: string; situacao: SituacaoMl; mudou_em: string | null; status: string | null }> = [];
  for (const id of e.mlOrderIds) {
    const r = await mlFetch(`https://api.mercadolibre.com/orders/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    const o = await r.json().catch(() => null);
    if (!o) return null;
    out.push({ ml_order_id: id, ...situacaoDaVenda(o), status: typeof o.status === "string" ? o.status : null });
  }
  return out;
}
