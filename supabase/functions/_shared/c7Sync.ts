// Regras puras da sincronização do catálogo pela API da C7 (rodada B).
// Sem I/O: usadas pela função c7-sync-catalogo. Decisões do fundador (18/12/2026):
//  • só produtos ligados por gtin / gtin_sku / sku são atualizados pela API;
//  • custo = preço da API (faixa do plano do dono, hoje GRUPO_VIP) — SÓ com o
//    interruptor c7_sync_state.usar_preco_vip ligado (Etapa 2). Desligado
//    (padrão, 18/12/2026), a API não mexe em custo, preço sugerido nem preço de
//    variação e não cria revisão de preço: o custo é o DROPSHIPPING do scraper;
//  • produto com variações (29/12/2026): cada variação é comparada e atualizada
//    com o preço do SEU par. O custo do produto (anúncio sem variação) é o da
//    variação ligada mais barata, nunca o da mais cara;
//  • tabela de preço da C7 ("Compra: Atacado", "Grupo Vip"…) não é variação: sai do
//    produto na primeira rodada que o encontrar (29/12/2026);
//  • diferença de custo acima de 30% não atualiza sozinha: vai para revisão e
//    avisa o admin (ex.: puzzles 69,99 × 27,50). Com variações, só a variação
//    que passou do limite fica segurada; as outras seguem atualizando. Vale também
//    para o custo do PRODUTO: se a troca de variação o muda mais de 30%, ele espera a
//    revisão, mesmo com a variação dentro do limite (29/12/2026);
//  • muitos preços mudando de uma vez (ex.: fim do plano VIP) → segura todos
//    os custos da rodada e avisa, em vez de atualizar tudo;
//  • estoque da variação (29/12/2026) = o da sua opção na API, religada por SKU/nome
//    quando a C7 troca os ids. Produto zerado zera todas. Sem opção que diga o
//    estoque dela, a variação segue o produto e nunca fica com número velho;
//  • PAUSADO ou ESGOTADO na API contam como estoque zero; INATIVO/RASCUNHO
//    tiram o produto do ar (is_active = false);
//  • muitos produtos zerando de uma vez (erro da C7) → segura esses estoques,
//    não repassa ao ML e avisa, igual à trava de preço.
import { ligacaoSuspeita } from "./c7Suspeita.ts";
import { type C7Produto, opcoesReais, religarVariacoes, semFaixas, type VarianteVelo } from "./c7Link.ts";

export const LIMITE_REVISAO_CUSTO = 0.30;
/** Trava em massa: pelo menos N produtos e X% da rodada com custo mudando mais que Y. */
export const TRAVA_MASSA_MIN_PRODUTOS = 30;
export const TRAVA_MASSA_FRACAO = 0.15;
export const TRAVA_MASSA_VARIACAO = 0.08;
/** Trava de estoque: mais de N produtos, ou mais de X% dos ligados, indo de "com estoque" para zero. */
export const TRAVA_ESTOQUE_MAX_PRODUTOS = 100;
export const TRAVA_ESTOQUE_FRACAO = 0.15;

const STATUS_ESTOQUE_ZERO = new Set(["PAUSADO", "ESGOTADO", "INATIVO", "RASCUNHO"]);
const STATUS_FORA_DO_AR = new Set(["INATIVO", "RASCUNHO"]);

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export function estoqueDaApi(p: C7Produto): number {
  const status = String(p.status ?? "").toUpperCase();
  if (STATUS_ESTOQUE_ZERO.has(status)) return 0;
  if (p.estoque?.disponivel === false) return 0;
  return Math.max(0, Math.floor(num(p.estoque?.quantidade) ?? 0));
}

export function ativoNaApi(p: C7Produto): boolean {
  return !STATUS_FORA_DO_AR.has(String(p.status ?? "").toUpperCase());
}

export type LinhaCatalogo = {
  external_id: string;
  cost_price: number | null;
  stock_quantity: number | null;
  is_active: boolean | null;
  variants: unknown;
  c7_preco_revisao?: { custo_atual?: number; custo_api?: number; detectado_em?: string; aprovar?: boolean; variacao?: string } | null;
  c7_ausente_desde?: string | null;
};

/** `variacao` = qual variação passou do limite (a pior delas); ausente = o produto inteiro. */
export type RevisaoPreco = { custo_atual: number; custo_api: number; diferenca_pct: number; detectado_em: string; variacao?: string };

export type Atualizacao = {
  /** colunas a gravar (vazio = nada mudou) */
  patch: Record<string, unknown>;
  /** mudou algo que o ml-sync-stock precisa repassar ao Mercado Livre */
  mudouParaMl: boolean;
  /** custo da API acima do limite de 30%: entrou (ou continua) em revisão */
  revisao: RevisaoPreco | null;
  /** custo segurado pela trava em massa */
  custoSegurado: boolean;
  /** maior mudança relativa de custo (API ÷ atual − 1) entre produto e variações, para a trava em massa */
  variacaoCusto: number | null;
  /** produto com preço diferente por variação */
  precoPorVariacao: boolean;
  /** tinha estoque e a API manda zerar (ou tirar do ar) */
  zerou: boolean;
  /** zerada segurada pela trava de estoque em massa */
  estoqueSegurado: boolean;
  /** variações que ganharam um id novo da API nesta rodada */
  religadas: number;
  /** valores das variações sem opção na API, num produto que tem opções lá */
  semOpcao: string[];
};

function lerVariantes(raw: unknown): VarianteVelo[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
}

const positivo = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};

/** Preço da API de cada variação ligada (posição em `variantes` → preço do par). */
export function precosPorVariacao(api: C7Produto, variantes: VarianteVelo[]): Map<number, number> {
  const opcoes = new Map(opcoesReais(api).map((o) => [o.id, o]));
  const precos = new Map<number, number>();
  variantes.forEach((v, i) => {
    const o = typeof v.c7_variation_id === "string" ? opcoes.get(v.c7_variation_id) : undefined;
    const p = o ? positivo(o.preco) ?? positivo(api.preco) : null;
    if (p !== null) precos.set(i, p);
  });
  return precos;
}

export function variacaoRelativa(atual: number | null, novo: number | null): number | null {
  const a = Number(atual ?? 0);
  if (!(a > 0) || novo === null || !(novo > 0)) return null;
  return novo / a - 1;
}

/**
 * Calcula o que gravar num produto ligado a partir do produto da API.
 * `travaPrecos` = a trava em massa está ligada nesta rodada.
 */
export function calcularAtualizacao(
  linha: LinhaCatalogo,
  api: C7Produto,
  opts: { travaPrecos: boolean; travaEstoque?: boolean; agora: string; usarPrecoApi?: boolean },
): Atualizacao {
  const usarPreco = opts.usarPrecoApi !== false;
  const brutas = lerVariantes(linha.variants);
  const gravadas = semFaixas(brutas);
  const variantes = religarVariacoes(gravadas, api);
  // Interruptor desligado: para o resto da função é como se a API não tivesse preço.
  const pares = usarPreco ? precosPorVariacao(api, variantes) : new Map<number, number>();
  const aprovado = linha.c7_preco_revisao?.aprovar === true;
  const custoAtual = Number(linha.cost_price ?? 0);
  const custoDaVariacao = (i: number) => positivo(variantes[i].cost_price) ?? custoAtual;

  // Cada comparação é uma variação com o preço do seu par; sem variação ligada, o produto.
  type Comparacao = { indice: number | null; atual: number; novo: number; mudou: number | null };
  const comparacoes: Comparacao[] = [...pares].map(([indice, novo]) => ({
    indice, atual: custoDaVariacao(indice), novo, mudou: variacaoRelativa(custoDaVariacao(indice), novo),
  }));
  const precoProduto = usarPreco && pares.size === 0 ? positivo(api.preco) : null;
  if (precoProduto !== null) {
    comparacoes.push({ indice: null, atual: custoAtual, novo: precoProduto, mudou: variacaoRelativa(custoAtual, precoProduto) });
  }
  const fora = aprovado ? [] : comparacoes.filter((c) => c.mudou !== null && Math.abs(c.mudou) > LIMITE_REVISAO_CUSTO);
  const dentro = comparacoes.filter((c) => !fora.includes(c));

  // Custo do produto com variações = a ligada mais barata (a que está em revisão conta com o custo de hoje).
  const aplicados = new Map(dentro.filter((c) => c.indice !== null).map((c) => [c.indice as number, c.novo]));
  const custoProposto = pares.size > 0
    ? (aplicados.size > 0 ? Math.min(...[...pares.keys()].map((i) => aplicados.get(i) ?? custoDaVariacao(i))) : null)
    : dentro.length > 0 ? precoProduto : null;
  // Beyblade (17,50 → 29,00): a variação foi de 35 para 29 e o produto passou a segui-la sem revisão.
  const mudancaDoProduto = variacaoRelativa(linha.cost_price, custoProposto);
  const produtoFora = !aprovado && mudancaDoProduto !== null && Math.abs(mudancaDoProduto) > LIMITE_REVISAO_CUSTO;
  if (produtoFora) fora.push({ indice: null, atual: custoAtual, novo: custoProposto!, mudou: mudancaDoProduto });
  const custoNovo = produtoFora ? null : custoProposto;

  let revisao: RevisaoPreco | null = null;
  if (fora.length > 0) {
    // O maior aumento vem antes de qualquer queda: é ele que decide se a compra pela API para.
    const pior = [...fora].sort((a, b) =>
      Number(b.mudou! > 0) - Number(a.mudou! > 0) || Math.abs(b.mudou!) - Math.abs(a.mudou!))[0];
    const variacao = pior.indice === null ? undefined : String(variantes[pior.indice].value ?? "") || undefined;
    const anterior = linha.c7_preco_revisao;
    revisao = {
      custo_atual: pior.atual,
      custo_api: pior.novo,
      diferenca_pct: r2(pior.mudou! * 100),
      // Mesma divergência de antes: mantém a data em que foi vista pela primeira vez.
      detectado_em: anterior?.custo_api === pior.novo && anterior?.detectado_em ? anterior.detectado_em : opts.agora,
      ...(variacao ? { variacao } : {}),
    };
  }

  const mudancaBase = variacaoRelativa(linha.cost_price, custoNovo);
  const mudancas = [...dentro.map((c) => c.mudou), mudancaBase].filter((m): m is number => m !== null);
  const custoSegurado = opts.travaPrecos && !aprovado && mudancas.some((m) => Math.abs(m) > 0.0001);
  const aplicarCusto = !custoSegurado;
  // Para a trava em massa: a maior mudança que entraria sozinha; se nada entra, a que foi para revisão.
  const maior = (xs: number[]) => xs.reduce<number | null>((m, x) => (m === null || Math.abs(x) > Math.abs(m) ? x : m), null);
  const variacaoCusto = maior(mudancas.filter((m) => Math.abs(m) <= LIMITE_REVISAO_CUSTO))
    ?? maior(comparacoes.map((c) => c.mudou).filter((m): m is number => m !== null));

  const opcoes = new Map(opcoesReais(api).map((o) => [o.id, o]));
  const estoqueProduto = estoqueDaApi(api);
  const ativo = ativoNaApi(api);
  const tinhaEstoque = Number(linha.stock_quantity ?? 0) > 0 && linha.is_active !== false;
  const zerou = tinhaEstoque && (estoqueProduto === 0 || !ativo);
  const estoqueSegurado = zerou && opts.travaEstoque === true;
  // Todas as opções em zero exato com o produto em estoque: a C7 não controla por opção
  // (mesma regra do scraper). Negativo é controle de verdade (vendeu além do estoque).
  const semControlePorOpcao = estoqueProduto > 0 && [...opcoes.values()].every((o) => (num(o.estoque) ?? 0) === 0);
  const seguirProduto = { stock: estoqueProduto, stock_managed: false };
  const semOpcao: string[] = [];
  const novasVariantes = variantes.map((v, i) => {
    const id = typeof v.c7_variation_id === "string" ? v.c7_variation_id : null;
    const o = id ? opcoes.get(id) : undefined;
    if (!o) {
      if (opcoes.size > 0) semOpcao.push(String(v.value ?? ""));
      if (estoqueSegurado) return v;
      // A API tem opções e esta não está lá: se já estava zerada, continua zerada.
      if (opcoes.size > 0 && v.stock_managed === true && Number(v.stock ?? 0) <= 0) return v;
      return { ...v, ...seguirProduto };
    }
    const estoque = estoqueProduto === 0 ? 0 : Math.max(0, Math.floor(num(o.estoque) ?? 0));
    // Na trava de estoque a variação mantém o estoque que já tinha.
    const novo: VarianteVelo = estoqueSegurado ? { ...v } : { ...v, ...(semControlePorOpcao ? seguirProduto : { stock: estoque, stock_managed: true }) };
    const preco = aplicados.get(i);
    if (aplicarCusto && preco !== undefined) novo.cost_price = preco;
    return novo;
  });

  const patch: Record<string, unknown> = {};
  if (!estoqueSegurado) {
    if (Number(linha.stock_quantity ?? 0) !== estoqueProduto) patch.stock_quantity = estoqueProduto;
    if ((linha.is_active !== false) !== ativo) patch.is_active = ativo;
  }
  if (linha.c7_ausente_desde) patch.c7_ausente_desde = null;
  if (JSON.stringify(novasVariantes) !== JSON.stringify(brutas)) patch.variants = novasVariantes;
  if (aplicarCusto && custoNovo !== null && Math.abs(custoNovo - custoAtual) > 0.0001) {
    patch.cost_price = custoNovo;
    patch.suggested_price = r2(custoNovo * 2);
  }
  if (revisao) {
    if (JSON.stringify(linha.c7_preco_revisao ?? null) !== JSON.stringify(revisao)) patch.c7_preco_revisao = revisao;
  } else if (linha.c7_preco_revisao && (usarPreco ? aplicarCusto && comparacoes.length > 0 : !ligacaoSuspeita(linha.c7_preco_revisao))) {
    // Com o interruptor desligado, revisão de preço da API não vale. A suspeita de ligação
    // errada continua valendo: é ela que impede a compra pela API.
    patch.c7_preco_revisao = null;
  }

  const religadas = variantes.filter((v, i) => v.c7_variation_id !== gravadas[i].c7_variation_id).length;
  // Segurado pela trava de estoque não vai ao ml-sync-stock nesta rodada.
  const mudouParaMl = !estoqueSegurado &&
    ("stock_quantity" in patch || "is_active" in patch || "cost_price" in patch || "variants" in patch);
  return { patch, mudouParaMl, revisao, custoSegurado, variacaoCusto, precoPorVariacao: new Set(pares.values()).size > 1, zerou, estoqueSegurado, religadas, semOpcao };
}

/** Trava em massa: muitos custos mudando de uma vez na mesma rodada. */
export function travaEmMassa(variacoes: Array<number | null>): { travar: boolean; mudando: number; avaliados: number } {
  const validas = variacoes.filter((v): v is number => v !== null);
  // Diferenças acima de 30% já vão para revisão individual: não contam aqui.
  const mudando = validas.filter((v) => Math.abs(v) > TRAVA_MASSA_VARIACAO && Math.abs(v) <= LIMITE_REVISAO_CUSTO).length;
  const travar = mudando >= TRAVA_MASSA_MIN_PRODUTOS && mudando / Math.max(1, validas.length) >= TRAVA_MASSA_FRACAO;
  return { travar, mudando, avaliados: validas.length };
}

/** Trava de estoque em massa: muitos ligados indo de "com estoque" para zero na mesma rodada. */
export function travaEstoqueEmMassa(zerando: number, totalLigados: number): boolean {
  return zerando > TRAVA_ESTOQUE_MAX_PRODUTOS || (totalLigados > 0 && zerando > totalLigados * TRAVA_ESTOQUE_FRACAO);
}

/**
 * Produto ligado POR VARIAÇÃO (um produto da API por variação, 18/12/2026).
 * Monta um produto "virtual" com uma opção por variação real, cada uma com o
 * estoque e o preço do seu produto da API (ou da opção dele), e aplica a mesma
 * regra de calcularAtualizacao. Assim:
 *  • estoque da variação = o do seu produto da API (0 se ele está fora do ar,
 *    sumiu da API ou se a variação não tem par);
 *  • estoque do produto = a soma; o produto só sai do ar se TODAS zerarem;
 *  • custo (só com usar_preco_vip) = cada variação com o do seu par; o do produto = a mais barata.
 * Produto da API ausente do mapa conta como estoque 0: quem chama precisa pôr
 * no mapa todos os produtos das variações (na sync incremental, buscando os que
 * não vieram na listagem).
 */
export function calcularAtualizacaoPorVariacao(
  linha: LinhaCatalogo,
  apis: Map<string, C7Produto>,
  opts: { travaPrecos: boolean; travaEstoque?: boolean; agora: string; usarPrecoApi?: boolean },
): Atualizacao {
  const brutas = lerVariantes(linha.variants);
  const gravadas = semFaixas(brutas);
  // Variação que é uma opção dentro do seu produto da API: religa se a C7 trocou o id.
  const originais = gravadas.map((v) => {
    const p = typeof v.c7_product_id === "string" && v.c7_variation_id ? apis.get(v.c7_product_id) : undefined;
    return p ? religarVariacoes(gravadas.filter((x) => x.c7_product_id === v.c7_product_id), p)
      .find((x) => x.name === v.name && x.value === v.value) ?? v : v;
  });
  const opcoes: Array<{ id: string; nome: string; estoque: number; preco: number | null }> = [];
  let soma = 0;
  // Cor sortida: duas variações no mesmo item da C7 dividem um estoque só, que conta uma vez.
  const somados = new Set<string>();
  let algumAtivo = false;
  const virtuais = originais.map((v, i) => {
    const pid = typeof v.c7_product_id === "string" && v.c7_product_id ? v.c7_product_id : null;
    const p = pid ? apis.get(pid) : undefined;
    let estoque = 0;
    let preco: number | null = null;
    let origem = "";
    if (p) {
      const ativo = ativoNaApi(p);
      if (ativo) algumAtivo = true;
      const base = estoqueDaApi(p);
      const opId = typeof v.c7_variation_id === "string" && v.c7_variation_id ? v.c7_variation_id : null;
      const reais = opcoesReais(p);
      const o = opId ? reais.find((x) => x.id === opId) : undefined;
      // Todas as opções em zero exato com o produto em estoque: a C7 não controla por opção.
      const controla = reais.some((x) => (num(x.estoque) ?? 0) !== 0);
      estoque = !ativo || base === 0 ? 0 : o && controla ? Math.max(0, Math.floor(num(o.estoque) ?? 0)) : base;
      origem = o && controla ? `${pid}|${opId}` : String(pid);
      preco = num(o?.preco) ?? num(p.preco);
    }
    if (!somados.has(origem)) soma += estoque;
    somados.add(origem);
    const id = `variacao-${i}`;
    opcoes.push({ id, nome: String(v.value ?? ""), estoque, preco });
    return { ...v, c7_variation_id: id };
  });
  const virtual: C7Produto = {
    id: "virtual",
    nome: "",
    status: algumAtivo ? "ATIVO" : "INATIVO",
    estoque: { disponivel: soma > 0, quantidade: soma },
    // Sem preço de produto: variação sem par não pode herdar o preço de outra.
    preco: null,
    variacoes: [{ nome: "Variação", opcoes }],
  };
  const a = calcularAtualizacao({ ...linha, variants: virtuais }, virtual, opts);
  // Devolve os ids de verdade nas variações.
  if (Array.isArray(a.patch.variants)) {
    const novas = (a.patch.variants as VarianteVelo[]).map((v, i) => {
      const { c7_variation_id: _virtual, ...resto } = v;
      const real = originais[i]?.c7_variation_id;
      return real === undefined ? resto : { ...resto, c7_variation_id: real };
    });
    if (JSON.stringify(novas) === JSON.stringify(brutas)) delete a.patch.variants;
    else a.patch.variants = novas;
  } else if (brutas.length !== gravadas.length) a.patch.variants = originais;
  a.religadas = originais.filter((v, i) => v.c7_variation_id !== gravadas[i].c7_variation_id).length;
  a.semOpcao = [];
  a.mudouParaMl = !a.estoqueSegurado &&
    ("stock_quantity" in a.patch || "is_active" in a.patch || "cost_price" in a.patch || "variants" in a.patch);
  return a;
}

/**
 * Preço DROPSHIPPING do scraper nas variações que já existem (com o estoque e o
 * id de variação da API): só troca `cost_price`. Casa por id da variação, SKU
 * único ou nome|valor. Variação sem par fica como está.
 */
export function precosDoScraperNasVariantes(existentesRaw: unknown, doScraper: VarianteVelo[]): VarianteVelo[] {
  const existentes = lerVariantes(existentesRaw);
  const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const porId = new Map<string, VarianteVelo>();
  const porSku = new Map<string, VarianteVelo[]>();
  const porNome = new Map<string, VarianteVelo>();
  for (const s of doScraper) {
    if (typeof s.c7_variation_id === "string" && s.c7_variation_id) porId.set(s.c7_variation_id, s);
    const sku = norm(s.sku);
    if (sku) porSku.set(sku, [...(porSku.get(sku) ?? []), s]);
    porNome.set(`${norm(s.name)}|${norm(s.value)}`, s);
  }
  return existentes.map((e) => {
    const id = typeof e.c7_variation_id === "string" ? e.c7_variation_id : null;
    const sku = norm(e.sku);
    const s = (id ? porId.get(id) : undefined)
      ?? (sku && porSku.get(sku)?.length === 1 ? porSku.get(sku)![0] : undefined)
      ?? porNome.get(`${norm(e.name)}|${norm(e.value)}`);
    const preco = num(s?.cost_price);
    return preco !== null && preco > 0 ? { ...e, cost_price: preco } : e;
  });
}

/**
 * Filtro PostgREST "ainda não ligado". ATENÇÃO: .neq("c7_link_status", "ligado")
 * NÃO casa linhas com NULL (no SQL, NULL <> 'ligado' dá NULL, não verdadeiro);
 * foi o bug da 1ª sync completa (18/12/2026), que não gravou nenhuma ligação.
 */
export const FILTRO_NAO_LIGADO = "c7_link_status.is.null,c7_link_status.neq.ligado";

/**
 * Produto que o admin desligou (c7_desligado_em, 0117): a sync não liga de novo sozinha.
 * Só a ligação à mão limpa a marca.
 */
export function podeLigarSozinho(l: { c7_link_status?: string | null; c7_desligado_em?: string | null }): boolean {
  return l.c7_link_status !== "ligado" && !l.c7_desligado_em;
}

/** O update afetou exatamente uma linha? (use com .select() no update; update sem linha não dá erro) */
export function afetouUmaLinha(data: unknown): boolean {
  return Array.isArray(data) && data.length === 1;
}

/** Produtos ligados que sumiram da listagem completa só contam se a listagem é confiável. */
export function listagemConfiavel(total: number, completa: boolean, totalAnterior: number | null): boolean {
  if (!completa || total <= 0) return false;
  if (totalAnterior && totalAnterior > 0) return total >= totalAnterior * 0.8;
  return total >= 500;
}
