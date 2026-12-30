// Regras puras de ligação entre o catálogo Velo e a API da C7 Integra.
// Sem I/O: usadas pelo diagnóstico (c7-api-diagnostico), pelo scraper (para
// preservar o id da variação) e, na rodada B, pela sincronização.
//
// Ligação de produto (decisão do fundador, 18/12/2026): os ids da C7 Drop e da
// API NÃO são iguais, então a ligação é só por GTIN (único dos dois lados) e
// SKU (do produto e das variações), conferindo um contra o outro. Nome + preço
// só vira sugestão na revisão. Nada é ligado no chute.

export type C7OpcaoVariacao = {
  id: string;
  nome: string;
  sku?: string | null;
  preco?: number | null;
  estoque?: number | null;
};
export type C7Variacao = { id?: string; nome: string; opcoes: C7OpcaoVariacao[] };
export type C7Produto = {
  id: string;
  sku?: string | null;
  nome: string;
  preco?: number | null;
  preco_promocional?: number | null;
  gtin?: string | null;
  ncm?: string | null;
  estoque?: { disponivel?: boolean; quantidade?: number } | null;
  status?: string | null;
  variacoes?: C7Variacao[] | null;
  atualizado_em?: string | null;
};

export function normTexto(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// A C7 cadastra a faixa de preço como se fosse variação ("Compra: Atacado",
// "Compra: Dropshipping", "Compra: Grupo Vip"). Não é variação de verdade e
// nunca entra na ligação.
const DIMENSOES_FALSAS = new Set(["compra", "compras", "faixa", "faixa de preco", "tier", "tabela", "tabela de preco"]);
const VALOR_DE_FAIXA = /^(preco |valor |tabela )?(de |do |para )?(atacado|atacadista|dropshipping|drop|dropshipper|(grupo )?vip( c7| c7drop)?|varejo|revenda|revendedor|revendedores)$/;

export function ehVariacaoDeFaixa(nome: unknown, valor: unknown): boolean {
  return DIMENSOES_FALSAS.has(normTexto(nome)) || VALOR_DE_FAIXA.test(normTexto(valor));
}

/** Só as variações de verdade (cor, tamanho, modelo). Tabela de preço da C7 nunca entra no catálogo. */
export function semFaixas<T extends { name?: unknown; value?: unknown }>(variantes: T[]): T[] {
  return variantes.filter((v) => !ehVariacaoDeFaixa(v?.name, v?.value));
}

export function gtinValido(v: unknown): string | null {
  const s = String(v ?? "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(s.length)) return null;
  if (/^0+$/.test(s)) return null;
  return s;
}

export type ProdutoVeloParaLigar = {
  external_id: string;
  gtin?: string | null;
  /** SKU do produto na C7 (catalog_products.c7_sku) */
  sku?: string | null;
  /** SKUs das variações (catalog_products.variants[].sku), sem as de faixa de preço */
  skus_variacoes?: Array<string | null | undefined>;
};

export type MetodoLigacao = "gtin" | "sku" | "gtin_sku";
export type ResultadoLigacao =
  | { status: "ligado"; metodo: MetodoLigacao; c7_product_id: string }
  | { status: "revisao"; motivo: string };

export type IndiceC7 = {
  porId: Map<string, C7Produto>;
  porGtin: Map<string, C7Produto[]>;
  /** SKU normalizado → ids dos produtos da API que usam esse SKU (no produto ou numa opção) */
  porSku: Map<string, Set<string>>;
  porNome: Map<string, C7Produto[]>;
};

function empilhar<T>(m: Map<string, T[]>, k: string, v: T) {
  const lista = m.get(k);
  if (lista) lista.push(v);
  else m.set(k, [v]);
}

function juntarSku(m: Map<string, Set<string>>, sku: unknown, id: string) {
  const k = normTexto(sku);
  if (!k) return;
  const s = m.get(k);
  if (s) s.add(id);
  else m.set(k, new Set([id]));
}

export function indexarC7(produtos: C7Produto[]): IndiceC7 {
  const porId = new Map<string, C7Produto>();
  const porGtin = new Map<string, C7Produto[]>();
  const porSku = new Map<string, Set<string>>();
  const porNome = new Map<string, C7Produto[]>();
  for (const p of produtos) {
    if (!p?.id) continue;
    porId.set(p.id, p);
    const g = gtinValido(p.gtin);
    if (g) empilhar(porGtin, g, p);
    juntarSku(porSku, p.sku, p.id);
    for (const o of opcoesReais(p)) juntarSku(porSku, o.sku, p.id);
    const n = normTexto(p.nome);
    if (n) empilhar(porNome, n, p);
  }
  return { porId, porGtin, porSku, porNome };
}

/** Todos os SKUs de um produto Velo, normalizados e sem repetição. */
export function skusDoProdutoVelo(v: ProdutoVeloParaLigar): string[] {
  const todos = [v.sku, ...(v.skus_variacoes ?? [])].map(normTexto).filter(Boolean);
  return Array.from(new Set(todos));
}

/**
 * GTINs e SKUs que aparecem em mais de um produto Velo: não servem para ligar.
 */
export function repetidosNaVelo(produtos: ProdutoVeloParaLigar[]): { gtins: Set<string>; skus: Set<string> } {
  const contaG = new Map<string, number>();
  const contaS = new Map<string, number>();
  for (const p of produtos) {
    const g = gtinValido(p.gtin);
    if (g) contaG.set(g, (contaG.get(g) ?? 0) + 1);
    for (const s of skusDoProdutoVelo(p)) contaS.set(s, (contaS.get(s) ?? 0) + 1);
  }
  const rep = (m: Map<string, number>) => new Set([...m].filter(([, n]) => n > 1).map(([k]) => k));
  return { gtins: rep(contaG), skus: rep(contaS) };
}

/**
 * Liga um produto Velo a um produto da API, só por GTIN e SKU:
 *  • GTIN vale quando é único na API e na Velo;
 *  • SKU vale quando é único na Velo e aponta para um só produto da API;
 *  • GTIN e SKU apontando para produtos diferentes → revisão;
 *  • nome + preço nunca liga (ver sugerirPorNome).
 */
export function ligarProduto(
  velo: ProdutoVeloParaLigar,
  idx: IndiceC7,
  repetidos: { gtins: Set<string>; skus: Set<string> } = { gtins: new Set(), skus: new Set() },
): ResultadoLigacao {
  // ---- GTIN
  let porGtin: string | null = null;
  let motivoGtin: string | null = null;
  const g = gtinValido(velo.gtin);
  if (!g) motivoGtin = "sem_gtin";
  else if (repetidos.gtins.has(g)) motivoGtin = "gtin_repetido_na_velo";
  else {
    const c = idx.porGtin.get(g) ?? [];
    if (c.length === 1) porGtin = c[0].id;
    else motivoGtin = c.length === 0 ? "gtin_nao_existe_na_api" : "gtin_repetido_na_api";
  }

  // ---- SKU (produto + variações)
  const alvos = new Set<string>();
  let skuAmbiguo = false;
  let skuSemApi = false;
  const skus = skusDoProdutoVelo(velo).filter((s) => !repetidos.skus.has(s));
  for (const s of skus) {
    const ids = idx.porSku.get(s);
    if (!ids || ids.size === 0) { skuSemApi = true; continue; }
    if (ids.size > 1) { skuAmbiguo = true; continue; }
    alvos.add([...ids][0]);
  }
  let porSku: string | null = null;
  let motivoSku: string | null = null;
  if (alvos.size === 1) porSku = [...alvos][0];
  else if (alvos.size > 1) motivoSku = "skus_apontam_para_produtos_diferentes";
  else if (skuAmbiguo) motivoSku = "sku_repetido_na_api";
  else if (skus.length === 0) motivoSku = skusDoProdutoVelo(velo).length > 0 ? "sku_repetido_na_velo" : "sem_sku";
  else if (skuSemApi) motivoSku = "sku_nao_existe_na_api";

  if (porGtin && porSku) {
    return porGtin === porSku
      ? { status: "ligado", metodo: "gtin_sku", c7_product_id: porGtin }
      : { status: "revisao", motivo: "gtin_e_sku_divergem" };
  }
  if (motivoSku === "skus_apontam_para_produtos_diferentes") return { status: "revisao", motivo: motivoSku };
  if (porGtin) return { status: "ligado", metodo: "gtin", c7_product_id: porGtin };
  if (porSku) return { status: "ligado", metodo: "sku", c7_product_id: porSku };
  return { status: "revisao", motivo: `${motivoGtin ?? "sem_gtin"}+${motivoSku ?? "sem_sku"}` };
}

/** Tolerância da sugestão por nome: a faixa VIP é 8–18% mais barata. */
export const TOLERANCIA_PRECO_NOME = 0.25;

/**
 * Só para a lista de revisão: produto da API com o mesmo nome (único) e preço
 * próximo. NUNCA liga sozinho.
 */
export function sugerirPorNome(nome: unknown, preco: unknown, idx: IndiceC7): string | null {
  const n = normTexto(nome);
  if (!n) return null;
  const c = idx.porNome.get(n) ?? [];
  if (c.length !== 1) return null;
  const api = Number(c[0].preco ?? 0);
  const ref = Number(preco ?? 0);
  if (api > 0 && ref > 0 && Math.abs(api - ref) / ref <= TOLERANCIA_PRECO_NOME) return c[0].id;
  return null;
}

export type VarianteVelo = {
  name?: unknown;
  value?: unknown;
  sku?: unknown;
  c7_variation_id?: unknown;
  [k: string]: unknown;
};

export type LigacaoVariacao = {
  indice: number;
  falsa: boolean;
  c7_variation_id: string | null;
  metodo: "sku" | "nome" | null;
};

/** Opções reais (sem faixa de preço) da API, achatadas. */
export function opcoesReais(p: C7Produto): Array<C7OpcaoVariacao & { dimensao: string }> {
  const out: Array<C7OpcaoVariacao & { dimensao: string }> = [];
  for (const v of p.variacoes ?? []) {
    for (const o of v.opcoes ?? []) {
      if (!o?.id || ehVariacaoDeFaixa(v.nome, o.nome)) continue;
      out.push({ ...o, dimensao: v.nome });
    }
  }
  return out;
}

/**
 * Liga cada variação Velo a uma opção da API: SKU igual (único dos dois lados;
 * cores que dividem o SKU do produto não ligam por ele) primeiro, depois
 * dimensão + valor iguais (únicos). Variações de faixa são ignoradas.
 */
export function ligarVariacoes(variantes: VarianteVelo[], p: C7Produto): LigacaoVariacao[] {
  const opcoes = opcoesReais(p);
  const porSku = new Map<string, C7OpcaoVariacao[]>();
  const porNome = new Map<string, C7OpcaoVariacao[]>();
  const porValor = new Map<string, C7OpcaoVariacao[]>();
  for (const o of opcoes) {
    const sku = normTexto(o.sku);
    if (sku) empilhar(porSku, sku, o);
    empilhar(porNome, `${normTexto(o.dimensao)}|${normTexto(o.nome)}`, o);
    empilhar(porValor, normTexto(o.nome), o);
  }
  const vezesNaVelo = new Map<string, number>();
  for (const v of variantes) {
    const sku = ehVariacaoDeFaixa(v.name, v.value) ? "" : normTexto(v.sku);
    if (sku) vezesNaVelo.set(sku, (vezesNaVelo.get(sku) ?? 0) + 1);
  }
  return variantes.map((v, indice) => {
    if (ehVariacaoDeFaixa(v.name, v.value)) return { indice, falsa: true, c7_variation_id: null, metodo: null };
    const sku = normTexto(v.sku);
    const s = sku && vezesNaVelo.get(sku) === 1 ? porSku.get(sku) ?? [] : [];
    if (s.length === 1) return { indice, falsa: false, c7_variation_id: s[0].id, metodo: "sku" };
    const porDim = porNome.get(`${normTexto(v.name)}|${normTexto(v.value)}`) ?? [];
    if (porDim.length === 1) return { indice, falsa: false, c7_variation_id: porDim[0].id, metodo: "nome" };
    // Só o valor ("Preto"), quando a dimensão tem outro nome na API ("Cor" × "Cores").
    if (porDim.length === 0) {
      const soValor = porValor.get(normTexto(v.value)) ?? [];
      if (soValor.length === 1) return { indice, falsa: false, c7_variation_id: soValor[0].id, metodo: "nome" };
    }
    return { indice, falsa: false, c7_variation_id: null, metodo: null };
  });
}

/**
 * A C7 recria as opções, com ids novos, quando o produto é editado (29/12/2026).
 * Id guardado que ainda existe na API fica; sem id, ou com id que sumiu, liga de
 * novo por SKU/nome. Opção que já é de outra variação, ou pedida por duas, não liga
 * ninguém: o id antigo fica e a compra pela API recusa, em vez de comprar errado.
 */
export function religarVariacoes(variantes: VarianteVelo[], p: C7Produto): VarianteVelo[] {
  const existentes = new Set(opcoesReais(p).map((o) => o.id));
  if (existentes.size === 0) return variantes;
  const vale = (v: VarianteVelo) => typeof v.c7_variation_id === "string" && existentes.has(v.c7_variation_id);
  if (variantes.every((v) => vale(v) || ehVariacaoDeFaixa(v.name, v.value))) return variantes;
  const novos = ligarVariacoes(variantes, p).map((l, i) => (vale(variantes[i]) ? null : l.c7_variation_id));
  const donos = new Map<string, number>();
  variantes.forEach((v, i) => {
    const id = vale(v) ? (v.c7_variation_id as string) : novos[i];
    if (id) donos.set(id, (donos.get(id) ?? 0) + 1);
  });
  return variantes.map((v, i) => {
    const id = novos[i];
    return id && donos.get(id) === 1 ? { ...v, c7_variation_id: id } : v;
  });
}

/**
 * O scraper reescreve o JSON `variants` inteiro a cada rodada. Esta função
 * devolve as variações novas com o `c7_variation_id` das antigas, casando por
 * SKU (quando único) ou por dimensão + valor.
 */
export function preservarIdsDeVariacao<T extends VarianteVelo>(novas: T[], antigasRaw: unknown): T[] {
  let antigas: unknown = antigasRaw;
  if (typeof antigas === "string") {
    try { antigas = JSON.parse(antigas); } catch { antigas = []; }
  }
  if (!Array.isArray(antigas) || antigas.length === 0) return novas;
  const porSku = new Map<string, string[]>();
  const porNome = new Map<string, string>();
  for (const a of antigas as VarianteVelo[]) {
    const id = typeof a?.c7_variation_id === "string" && a.c7_variation_id ? a.c7_variation_id : null;
    if (!id) continue;
    const sku = normTexto(a.sku);
    if (sku && !(porSku.get(sku) ?? []).includes(id)) empilhar(porSku, sku, id);
    porNome.set(`${normTexto(a.name)}|${normTexto(a.value)}`, id);
  }
  if (porSku.size === 0 && porNome.size === 0) return novas;
  return novas.map((n) => {
    if (n.c7_variation_id) return n;
    const sku = normTexto(n.sku);
    const s = sku ? porSku.get(sku) ?? [] : [];
    const id = s.length === 1 ? s[0] : porNome.get(`${normTexto(n.name)}|${normTexto(n.value)}`) ?? null;
    return id ? { ...n, c7_variation_id: id } : n;
  });
}
