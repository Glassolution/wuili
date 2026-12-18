// Regras puras de ligação entre o catálogo Velo e a API da C7 Integra.
// Sem I/O: usadas pelo diagnóstico (c7-api-diagnostico), pelo scraper (para
// preservar o id da variação) e, na rodada B, pela sincronização.
//
// Ordem da ligação de produto (decisão do fundador, 18/12/2026):
//   1. id da C7 Drop igual ao id da API
//   2. GTIN, só quando é único dos dois lados
//   3. nome igual + preço próximo, só quando o nome é único
//   4. o resto vai para revisão. Nada é ligado no chute.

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
const DIMENSOES_FALSAS = new Set(["compra", "faixa", "faixa de preco", "tier", "tabela", "tabela de preco"]);
const VALORES_DE_FAIXA = new Set(["atacado", "dropshipping", "drop", "grupo vip", "vip", "varejo"]);

export function ehVariacaoDeFaixa(nome: unknown, valor: unknown): boolean {
  const n = normTexto(nome);
  const v = normTexto(valor);
  if (DIMENSOES_FALSAS.has(n)) return true;
  return VALORES_DE_FAIXA.has(v);
}

export function gtinValido(v: unknown): string | null {
  const s = String(v ?? "").replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(s.length)) return null;
  if (/^0+$/.test(s)) return null;
  return s;
}

export type ProdutoVeloParaLigar = {
  external_id: string;
  /** id do produto no site da C7 Drop */
  c7drop_id?: string | null;
  gtin?: string | null;
  /** nome como a C7 Drop escreve (o título da Velo é reescrito pelo autoFix) */
  nome_c7?: string | null;
  /** preço de referência da C7 Drop para conferir a ligação por nome */
  preco_c7?: number | null;
};

export type ResultadoLigacao =
  | { status: "ligado"; metodo: "id" | "gtin" | "nome_preco"; c7_product_id: string }
  | { status: "revisao"; motivo: string };

export type IndiceC7 = {
  porId: Map<string, C7Produto>;
  porGtin: Map<string, C7Produto[]>;
  porNome: Map<string, C7Produto[]>;
};

function empilhar<T>(m: Map<string, T[]>, k: string, v: T) {
  const lista = m.get(k);
  if (lista) lista.push(v);
  else m.set(k, [v]);
}

export function indexarC7(produtos: C7Produto[]): IndiceC7 {
  const porId = new Map<string, C7Produto>();
  const porGtin = new Map<string, C7Produto[]>();
  const porNome = new Map<string, C7Produto[]>();
  for (const p of produtos) {
    if (!p?.id) continue;
    porId.set(p.id, p);
    const g = gtinValido(p.gtin);
    if (g) empilhar(porGtin, g, p);
    const n = normTexto(p.nome);
    if (n) empilhar(porNome, n, p);
  }
  return { porId, porGtin, porNome };
}

/** Tolerância do preço na ligação por nome: a faixa VIP é 8–18% mais barata. */
export const TOLERANCIA_PRECO_NOME = 0.25;

/**
 * Liga um produto Velo a um produto da API. `gtinsVeloRepetidos` = GTINs que
 * aparecem em mais de um produto Velo (não servem para ligar).
 */
export function ligarProduto(
  velo: ProdutoVeloParaLigar,
  idx: IndiceC7,
  gtinsVeloRepetidos: Set<string> = new Set(),
): ResultadoLigacao {
  if (velo.c7drop_id && idx.porId.has(velo.c7drop_id)) {
    return { status: "ligado", metodo: "id", c7_product_id: velo.c7drop_id };
  }
  const g = gtinValido(velo.gtin);
  if (g && !gtinsVeloRepetidos.has(g)) {
    const candidatos = idx.porGtin.get(g) ?? [];
    if (candidatos.length === 1) {
      return { status: "ligado", metodo: "gtin", c7_product_id: candidatos[0].id };
    }
  }
  const n = normTexto(velo.nome_c7);
  if (n) {
    const candidatos = idx.porNome.get(n) ?? [];
    if (candidatos.length === 1) {
      const api = Number(candidatos[0].preco ?? 0);
      const ref = Number(velo.preco_c7 ?? 0);
      if (api > 0 && ref > 0 && Math.abs(api - ref) / ref <= TOLERANCIA_PRECO_NOME) {
        return { status: "ligado", metodo: "nome_preco", c7_product_id: candidatos[0].id };
      }
      return { status: "revisao", motivo: "nome_igual_preco_distante" };
    }
    if (candidatos.length > 1) return { status: "revisao", motivo: "nome_repetido_na_api" };
  }
  if (g && (idx.porGtin.get(g)?.length ?? 0) > 1) return { status: "revisao", motivo: "gtin_repetido_na_api" };
  if (g && gtinsVeloRepetidos.has(g)) return { status: "revisao", motivo: "gtin_repetido_na_velo" };
  return { status: "revisao", motivo: "sem_correspondencia" };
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
 * Liga cada variação Velo a uma opção da API: SKU igual (único) primeiro,
 * depois dimensão + valor iguais (únicos). Variações de faixa são ignoradas.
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
  return variantes.map((v, indice) => {
    if (ehVariacaoDeFaixa(v.name, v.value)) return { indice, falsa: true, c7_variation_id: null, metodo: null };
    const sku = normTexto(v.sku);
    const s = sku ? porSku.get(sku) ?? [] : [];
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
