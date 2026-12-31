// Regra "é da Velo" (31/12/2026, pedido do dono): só venda de produto da Velo é guardada.
//
// O vendedor pode ter outros negócios na mesma conta do Mercado Livre. A venda é da Velo quando
// o anúncio foi publicado por aqui ou o item é, com certeza alta, um produto da C7 (SKU, código
// de barras ou título inteiro). A comparação fica no banco (public.vendas_da_velo, 0132): a mesma
// regra vale para a entrada de pedidos e para os pedidos antigos.
//
//  • Conferida a cada venda, sem lembrar do "não": anúncio ligado à C7 depois passa a entrar.
//  • Erro no banco ou o ML fora = VendaSemResposta. Quem chama tenta de novo; nunca descarta no escuro.
//  • Vários itens: entra se pelo menos um for da Velo, e só esses itens ficam no pedido.
//  • Nada da venda de fora é gravado nem escrito em log (só o número da venda na fila do webhook).

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;
// deno-lint-ignore no-explicit-any -- pedido cru do Mercado Livre
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type MlRaw = any;
type Buscar = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

export class VendaSemResposta extends Error {}

export type LigacaoVelo = { motivo: "anuncio" | "codigo" | "titulo"; catalog_product_id: string | null };
type Consulta = { chave: string; item_id: string | null; codigos: string[]; titulo: string | null };

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function codigosDoItem(oi: MlRaw): string[] {
  return [...new Set([oi?.item?.seller_sku, oi?.item?.seller_custom_field].map(texto).filter(Boolean))];
}

/** SKU e código de barras do anúncio (GET /items), quando a venda não traz. */
export function codigosDoAnuncio(item: MlRaw, variacaoId: unknown): string[] {
  const variacoes = Array.isArray(item?.variations) ? item.variations : [];
  const vendida = texto(variacaoId) ? variacoes.filter((v: MlRaw) => texto(v?.id) === texto(variacaoId)) : [];
  const fontes = [item, ...vendida];
  const out: string[] = [];
  for (const f of fontes) {
    out.push(texto(f?.seller_custom_field), texto(f?.seller_sku));
    for (const a of Array.isArray(f?.attributes) ? f.attributes : []) {
      if (["GTIN", "SELLER_SKU", "EAN"].includes(texto(a?.id).toUpperCase())) {
        // Vários códigos de barras vêm juntos, separados por vírgula.
        out.push(...texto(a?.value_name).split(",").map((x) => x.trim()));
      }
    }
  }
  return [...new Set(out.filter(Boolean))];
}

async function consultar(supa: Supa, itens: Consulta[]): Promise<Map<string, LigacaoVelo>> {
  const out = new Map<string, LigacaoVelo>();
  if (itens.length === 0) return out;
  const { data, error } = await supa.rpc("vendas_da_velo", { p_itens: itens });
  if (error) throw new VendaSemResposta(`vendas_da_velo: ${error.message}`);
  for (const r of (data ?? []) as Array<{ chave: string } & LigacaoVelo>) {
    out.set(r.chave, { motivo: r.motivo, catalog_product_id: r.catalog_product_id ?? null });
  }
  return out;
}

const VALE_MS = 10 * 60_000;
const anunciosLidos = new Map<string, { em: number; item: MlRaw }>();

async function lerAnuncio(itemId: string, token: string, buscar: Buscar): Promise<MlRaw> {
  const guardado = anunciosLidos.get(itemId);
  if (guardado && Date.now() - guardado.em < VALE_MS) return guardado.item;
  let r: Response;
  try {
    r = await buscar(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}?include_attributes=all`, { headers: { Authorization: `Bearer ${token}` } });
  } catch (e) {
    throw new VendaSemResposta(`anúncio: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (r.status === 429 || r.status >= 500 || r.status === 401) {
    await r.text().catch(() => "");
    throw new VendaSemResposta(`anúncio http ${r.status}`);
  }
  // 403/404: o anúncio não abre mais; decide só com o que veio na venda.
  const item = r.ok ? await r.json().catch(() => null) : (await r.text().catch(() => ""), null);
  if (anunciosLidos.size > 2000) anunciosLidos.clear();
  anunciosLidos.set(itemId, { em: Date.now(), item });
  return item;
}

export const esquecerAnunciosLidos = () => anunciosLidos.clear();

const itensDe = (o: MlRaw): MlRaw[] => (Array.isArray(o?.order_items) ? o.order_items : []);

/**
 * Para cada venda (na ordem recebida), a ligação de cada item com a Velo (`null` = de fora).
 * Lança VendaSemResposta quando não dá para saber.
 */
export async function ligacoesDasVendas(supa: Supa, vendas: MlRaw[], token: string, buscar: Buscar): Promise<Array<Array<LigacaoVelo | null>>> {
  const consulta = (oi: MlRaw, chave: string, extra: string[] = []): Consulta => ({
    chave,
    item_id: texto(oi?.item?.id) || null,
    codigos: [...codigosDoItem(oi), ...extra],
    titulo: texto(oi?.item?.title) || null,
  });
  const todos: Array<{ chave: string; oi: MlRaw }> = [];
  vendas.forEach((v, n) => itensDe(v).forEach((oi, i) => todos.push({ chave: `${n}:${i}`, oi })));
  const achados = await consultar(supa, todos.map(({ chave, oi }) => consulta(oi, chave)));

  // O que sobrou: olha o SKU e o código de barras no próprio anúncio.
  const segunda: Consulta[] = [];
  for (const { chave, oi } of todos) {
    const id = texto(oi?.item?.id);
    if (achados.has(chave) || !id) continue;
    const anuncio = await lerAnuncio(id, token, buscar);
    const codigos = anuncio ? codigosDoAnuncio(anuncio, oi?.item?.variation_id) : [];
    if (codigos.length > 0) segunda.push(consulta(oi, chave, codigos));
  }
  for (const [chave, l] of await consultar(supa, segunda)) achados.set(chave, l);
  return vendas.map((v, n) => itensDe(v).map((_, i) => achados.get(`${n}:${i}`) ?? null));
}

/** O pedido só com os itens da Velo. Item de fora sai inteiro; o total passa a ser o dos itens que ficaram. */
export function soItensDaVelo(venda: MlRaw, ligacoes: Array<LigacaoVelo | null>): MlRaw {
  const itens = itensDe(venda);
  const ficam = itens.filter((_, i) => ligacoes[i]);
  if (ficam.length === itens.length) return venda;
  const total = ficam.reduce((s, oi) => s + Number(oi?.unit_price ?? 0) * Number(oi?.quantity ?? 1), 0);
  return { ...venda, order_items: ficam, total_amount: Math.round(total * 100) / 100, velo_itens_de_fora: itens.length - ficam.length };
}

/** Pedido já guardado que tem que continuar: ligado ao catálogo ou com compra na C7 (o anúncio pode ter sido apagado). */
export async function pedidoJaDaVelo(supa: Supa, mlOrderId: string, existente: { catalog_product_id?: string | null } | null): Promise<boolean> {
  if (!existente) return false;
  if (existente.catalog_product_id) return true;
  const { data, error } = await supa.from("c7_compras").select("id").contains("ml_order_ids", [mlOrderId]).limit(1);
  if (error) throw new VendaSemResposta(`c7_compras: ${error.message}`);
  return (data ?? []).length > 0;
}

/**
 * Decide uma venda. `null` = de fora: não guardar nada. Senão, o pedido só com os itens da Velo e o
 * produto do catálogo do primeiro item, quando aponta para um só.
 */
export async function vendaDaVelo(
  supa: Supa,
  p: { venda: MlRaw; mlOrderId: string; existente: { catalog_product_id?: string | null } | null; token: string; buscar: Buscar; ligacoes?: Array<LigacaoVelo | null> },
): Promise<{ venda: MlRaw; catalogProductId: string | null } | null> {
  const ligacoes = p.ligacoes ?? (await ligacoesDasVendas(supa, [p.venda], p.token, p.buscar))[0];
  const primeira = ligacoes.find((l) => l) ?? null;
  if (primeira) return { venda: soItensDaVelo(p.venda, ligacoes), catalogProductId: primeira.catalog_product_id };
  return (await pedidoJaDaVelo(supa, p.mlOrderId, p.existente)) ? { venda: p.venda, catalogProductId: null } : null;
}
