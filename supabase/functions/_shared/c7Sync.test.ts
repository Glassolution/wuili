import { describe, it, expect } from "vitest";
import { afetouUmaLinha, ativoNaApi, calcularAtualizacao, calcularAtualizacaoPorVariacao, precosDoScraperNasVariantes, FILTRO_NAO_LIGADO, precosPorVariacao, estoqueDaApi, listagemConfiavel, travaEmMassa, travaEstoqueEmMassa } from "./c7Sync";
import { ligacaoSuspeita } from "./c7Suspeita";
import { custoDaVariante, estoqueDaVariante } from "./estoqueVariante";
import { type C7Produto, religarVariacoes } from "./c7Link";

const agora = "2026-12-18T12:00:00.000Z";
const prod = (o: Partial<C7Produto> = {}): C7Produto => ({ id: "cm-1", nome: "X", preco: 20, status: "ATIVO", estoque: { disponivel: true, quantidade: 10 }, ...o });
const linha = (o: Record<string, unknown> = {}) => ({ external_id: "x", cost_price: 21, stock_quantity: 10, is_active: true, variants: [], ...o });

describe("estoque e status da API", () => {
  it("PAUSADO e ESGOTADO contam como zero, mas o produto continua ativo", () => {
    expect(estoqueDaApi(prod({ status: "PAUSADO" }))).toBe(0);
    expect(estoqueDaApi(prod({ status: "ESGOTADO" }))).toBe(0);
    expect(ativoNaApi(prod({ status: "PAUSADO" }))).toBe(true);
  });
  it("INATIVO tira do ar; disponivel=false zera", () => {
    expect(ativoNaApi(prod({ status: "INATIVO" }))).toBe(false);
    expect(estoqueDaApi(prod({ estoque: { disponivel: false, quantidade: 5 } }))).toBe(0);
    expect(estoqueDaApi(prod())).toBe(10);
  });
});

describe("custo por variação", () => {
  const api = prod({
    preco: 30,
    variacoes: [
      { nome: "Compra", opcoes: [{ id: "f1", nome: "Atacado", preco: 1 }] },
      { nome: "Capacidade", opcoes: [{ id: "o32", nome: "32GB", preco: 36.99, estoque: 4 }, { id: "o128", nome: "128GB", preco: 129, estoque: 0 }] },
    ],
  });
  const variantes = [
    { name: "Capacidade", value: "32GB", c7_variation_id: "o32", cost_price: 30 },
    { name: "Capacidade", value: "128GB", c7_variation_id: "o128", cost_price: 30 },
  ];
  it("cada variação ligada tem o preço da sua opção; faixa e opção que sumiu ficam de fora", () => {
    expect([...precosPorVariacao(api, variantes)]).toEqual([[0, 36.99], [1, 129]]);
    expect(precosPorVariacao(api, [{ name: "Compra", value: "Atacado", c7_variation_id: "f1" }, { name: "Capacidade", value: "8GB", c7_variation_id: "sumiu" }]).size).toBe(0);
  });
  it("sem variação ligada usa o preço do produto", () => {
    expect(calcularAtualizacao(linha({ cost_price: 28 }), api, { travaPrecos: false, agora }).patch.cost_price).toBe(30);
  });
  it("grava preço e estoque de cada variação", () => {
    const vs = [{ ...variantes[0], cost_price: 35 }, { ...variantes[1], cost_price: 120 }];
    const r = calcularAtualizacao(linha({ cost_price: 35, variants: vs }), api, { travaPrecos: false, agora });
    expect(r.patch.cost_price).toBe(36.99);
    expect(r.revisao).toBeNull();
    expect(r.patch.variants).toEqual([
      { name: "Capacidade", value: "32GB", c7_variation_id: "o32", cost_price: 36.99, stock: 4, stock_managed: true },
      { name: "Capacidade", value: "128GB", c7_variation_id: "o128", cost_price: 129, stock: 0, stock_managed: true },
    ]);
  });
});

describe("revisão acima de 30%", () => {
  it("não atualiza o custo e registra a revisão", () => {
    const r = calcularAtualizacao(linha({ cost_price: 69.99 }), prod({ preco: 27.5 }), { travaPrecos: false, agora });
    expect(r.patch.cost_price).toBeUndefined();
    expect(r.revisao).toMatchObject({ custo_atual: 69.99, custo_api: 27.5, detectado_em: agora });
    expect(r.patch.c7_preco_revisao).toMatchObject({ custo_api: 27.5 });
  });
  it("estoque continua atualizando mesmo com o custo em revisão", () => {
    const r = calcularAtualizacao(linha({ cost_price: 39, stock_quantity: 3 }), prod({ preco: 115, status: "ESGOTADO" }), { travaPrecos: false, agora });
    expect(r.patch.stock_quantity).toBe(0);
    expect(r.patch.cost_price).toBeUndefined();
  });
  it("revisão repetida não regrava nem muda a data", () => {
    const anterior = { custo_atual: 69.99, custo_api: 27.5, diferenca_pct: -60.71, detectado_em: "2026-12-10T00:00:00.000Z" };
    const r = calcularAtualizacao(linha({ cost_price: 69.99, c7_preco_revisao: anterior }), prod({ preco: 27.5 }), { travaPrecos: false, agora });
    expect(r.revisao?.detectado_em).toBe(anterior.detectado_em);
    expect("c7_preco_revisao" in r.patch).toBe(false);
  });
  it("aprovada pelo admin aplica o custo e limpa a revisão", () => {
    const r = calcularAtualizacao(linha({ cost_price: 69.99, c7_preco_revisao: { custo_api: 27.5, aprovar: true } }), prod({ preco: 27.5 }), { travaPrecos: false, agora });
    expect(r.patch.cost_price).toBe(27.5);
    expect(r.patch.suggested_price).toBe(55);
    expect(r.patch.c7_preco_revisao).toBeNull();
  });
});

describe("custo normal e trava em massa", () => {
  it("diferença pequena atualiza custo e preço sugerido", () => {
    const r = calcularAtualizacao(linha({ cost_price: 17.5 }), prod({ preco: 14.5 }), { travaPrecos: false, agora });
    expect(r.patch).toMatchObject({ cost_price: 14.5, suggested_price: 29 });
    expect(r.mudouParaMl).toBe(true);
  });
  it("com a trava ligada o custo fica segurado, o estoque não", () => {
    const r = calcularAtualizacao(linha({ cost_price: 17.5, stock_quantity: 0 }), prod({ preco: 14.5 }), { travaPrecos: true, agora });
    expect(r.custoSegurado).toBe(true);
    expect(r.patch.cost_price).toBeUndefined();
    expect(r.patch.stock_quantity).toBe(10);
  });
  it("nada mudou → patch vazio", () => {
    const r = calcularAtualizacao(linha({ cost_price: 20 }), prod(), { travaPrecos: false, agora });
    expect(r.patch).toEqual({});
    expect(r.mudouParaMl).toBe(false);
  });
  it("trava só com muitos produtos e boa parte da rodada", () => {
    expect(travaEmMassa([...Array(40).fill(0.12), ...Array(100).fill(0)]).travar).toBe(true);
    expect(travaEmMassa([...Array(20).fill(0.12), ...Array(10).fill(0)]).travar).toBe(false);
    expect(travaEmMassa([...Array(40).fill(0.12), ...Array(400).fill(0)]).travar).toBe(false);
    // acima de 30% vai para revisão individual e não conta para a trava
    expect(travaEmMassa(Array(60).fill(0.5)).travar).toBe(false);
  });
});

describe("trava de estoque em massa", () => {
  it("mais de 100 produtos ou mais de 15% dos ligados zerando trava", () => {
    expect(travaEstoqueEmMassa(101, 5000)).toBe(true);
    expect(travaEstoqueEmMassa(100, 1163)).toBe(false);
    expect(travaEstoqueEmMassa(20, 100)).toBe(true);
    expect(travaEstoqueEmMassa(15, 100)).toBe(false);
    expect(travaEstoqueEmMassa(0, 0)).toBe(false);
  });
  it("marca quem tinha estoque e a API zera ou tira do ar", () => {
    expect(calcularAtualizacao(linha(), prod({ status: "PAUSADO" }), { travaPrecos: false, agora }).zerou).toBe(true);
    expect(calcularAtualizacao(linha(), prod({ status: "INATIVO" }), { travaPrecos: false, agora }).zerou).toBe(true);
    expect(calcularAtualizacao(linha({ stock_quantity: 0 }), prod({ status: "ESGOTADO" }), { travaPrecos: false, agora }).zerou).toBe(false);
    expect(calcularAtualizacao(linha(), prod({ estoque: { disponivel: true, quantidade: 2 } }), { travaPrecos: false, agora }).zerou).toBe(false);
  });
  it("com a trava ligada mantém estoque, status e variações, e não vai ao ML", () => {
    const variants = [{ name: "Cor", value: "Azul", c7_variation_id: "o1", stock: 5, stock_managed: true, cost_price: 20 }];
    const api = prod({ status: "ESGOTADO", preco: 19, variacoes: [{ nome: "Cor", opcoes: [{ id: "o1", nome: "Azul", preco: 19, estoque: 0 }] }] });
    const r = calcularAtualizacao(linha({ cost_price: 20, variants }), api, { travaPrecos: false, travaEstoque: true, agora });
    expect(r.estoqueSegurado).toBe(true);
    expect(r.patch.stock_quantity).toBeUndefined();
    expect(r.patch.is_active).toBeUndefined();
    expect((r.patch.variants as Array<{ stock: number }>)[0].stock).toBe(5);
    expect(r.patch.cost_price).toBe(19);
    expect(r.mudouParaMl).toBe(false);
  });
  it("a trava não segura quem não zerou", () => {
    const r = calcularAtualizacao(linha({ stock_quantity: 10 }), prod({ estoque: { disponivel: true, quantidade: 3 } }), { travaPrecos: false, travaEstoque: true, agora });
    expect(r.estoqueSegurado).toBe(false);
    expect(r.patch.stock_quantity).toBe(3);
  });
});

describe("listagem confiável para pausar quem sumiu", () => {
  it("exige listagem completa e pelo menos 80% do total anterior", () => {
    expect(listagemConfiavel(1400, true, 1410)).toBe(true);
    expect(listagemConfiavel(1000, true, 1400)).toBe(false);
    expect(listagemConfiavel(1400, false, 1400)).toBe(false);
    expect(listagemConfiavel(300, true, null)).toBe(false);
  });
});

// Lógica de três valores do SQL, como o PostgREST aplica: NULL comparado com
// qualquer coisa dá "desconhecido", e o WHERE só pega o que dá verdadeiro.
type Sql = boolean | null;
const neq = (col: string | null, v: string): Sql => (col === null ? null : col !== v);
const isNull = (col: string | null): Sql => col === null;
const or = (...xs: Sql[]): Sql => (xs.some((x) => x === true) ? true : xs.some((x) => x === null) ? null : false);
const pega = (r: Sql) => r === true;
const avaliarFiltroNaoLigado = (col: string | null): Sql => {
  // FILTRO_NAO_LIGADO = "c7_link_status.is.null,c7_link_status.neq.ligado"
  const partes = FILTRO_NAO_LIGADO.split(",").map((t) => t.replace(/^c7_link_status\./, ""));
  return or(...partes.map((t) => (t === "is.null" ? isNull(col) : neq(col, t.replace(/^neq\./, "")))));
};

describe("filtro da ligação e NULL (bug da 1ª sync completa)", () => {
  const status = [null, "revisao", "ligado"];
  it(".neq('ligado') sozinho NÃO pega NULL — por isso nenhuma ligação foi gravada", () => {
    expect(status.filter((s) => pega(neq(s, "ligado")))).toEqual(["revisao"]);
  });
  it("o filtro novo pega NULL e 'revisao', e nunca regrava 'ligado'", () => {
    expect(status.filter((s) => pega(avaliarFiltroNaoLigado(s)))).toEqual([null, "revisao"]);
  });
  it("só conta como gravado quando o update devolve exatamente 1 linha", () => {
    expect(afetouUmaLinha([{ external_id: "x" }])).toBe(true);
    expect(afetouUmaLinha([])).toBe(false);
    expect(afetouUmaLinha(null)).toBe(false);
    expect(afetouUmaLinha([{}, {}])).toBe(false);
  });
});

describe("interruptor usar_preco_vip desligado (custo DROPSHIPPING do scraper)", () => {
  const off = { travaPrecos: false, agora, usarPrecoApi: false };
  it("não grava custo, preço sugerido nem preço de variação; estoque continua", () => {
    const variants = [{ name: "Cor", value: "Azul", c7_variation_id: "o1", cost_price: 30, stock: 5, stock_managed: true }];
    const api = prod({ preco: 25, estoque: { disponivel: true, quantidade: 3 }, variacoes: [{ nome: "Cor", opcoes: [{ id: "o1", nome: "Azul", preco: 25, estoque: 2 }] }] });
    const r = calcularAtualizacao(linha({ cost_price: 30, stock_quantity: 10, variants }), api, off);
    expect(r.patch.cost_price).toBeUndefined();
    expect(r.patch.suggested_price).toBeUndefined();
    expect(r.patch.stock_quantity).toBe(3);
    expect(r.patch.variants).toEqual([{ ...variants[0], stock: 2 }]);
    expect(r.variacaoCusto).toBeNull();
  });
  it("não cria revisão de preço e limpa a que existia", () => {
    const r = calcularAtualizacao(linha({ cost_price: 69.99, c7_preco_revisao: { custo_api: 27.5, custo_atual: 69.99 } }), prod({ preco: 27.5 }), off);
    expect(r.revisao).toBeNull();
    expect(r.patch.c7_preco_revisao).toBeNull();
    expect(r.patch.cost_price).toBeUndefined();
  });
  it("a trava de preço nunca segura nada", () => {
    const r = calcularAtualizacao(linha({ cost_price: 17.5 }), prod({ preco: 14.5 }), { ...off, travaPrecos: true });
    expect(r.custoSegurado).toBe(false);
    expect(r.patch).toEqual({});
  });
});

describe("preço DROPSHIPPING do scraper nas variações ligadas", () => {
  it("troca só o cost_price e mantém estoque e id da API", () => {
    const existentes = [
      { name: "Cor", value: "Dourado", stock: 40, stock_managed: true, cost_price: 30.5, c7_variation_id: "v-d" },
      { name: "Cor", value: "Prata", stock: 0, stock_managed: true, cost_price: 24.5, c7_variation_id: "v-p" },
      { name: "Cor", value: "Roxo", stock: 3, cost_price: 20 },
    ];
    const doScraper = [
      { name: "Cor", value: "Dourado", stock: 999, cost_price: 33, c7_variation_id: "v-d" },
      { name: "cor", value: "prata", stock: 999, cost_price: 27 },
    ];
    expect(precosDoScraperNasVariantes(existentes, doScraper)).toEqual([
      { ...existentes[0], cost_price: 33 },
      { ...existentes[1], cost_price: 27 },
      existentes[2],
    ]);
  });
});

describe("produto ligado por variação (um produto da API por variação)", () => {
  const off = { travaPrecos: false, agora, usarPrecoApi: false };
  const variants = [
    { name: "Compra", value: "Atacado", stock: 5 },
    { name: "Tamanho", value: "1TB", c7_product_id: "a1", stock: 9, stock_managed: false },
    { name: "Tamanho", value: "2TB", c7_product_id: "a2", stock: 9, stock_managed: false },
    { name: "Tamanho", value: "16GB", stock: 9 },
  ];
  const apis = new Map([
    ["a1", prod({ id: "a1", estoque: { disponivel: true, quantidade: 4 } })],
    ["a2", prod({ id: "a2", status: "ESGOTADO", estoque: { disponivel: true, quantidade: 7 } })],
  ]);
  it("estoque de cada variação vem do seu produto; sem par = 0; produto = soma", () => {
    const r = calcularAtualizacaoPorVariacao(linha({ stock_quantity: 27, variants }), apis, off);
    expect(r.patch.stock_quantity).toBe(4);
    expect(r.patch.is_active).toBeUndefined();
    expect(r.patch.variants).toEqual([
      { ...variants[1], stock: 4, stock_managed: true },
      { ...variants[2], stock: 0, stock_managed: true },
      { ...variants[3], stock: 0, stock_managed: true },
    ]);
    expect(r.mudouParaMl).toBe(true);
  });
  it("uma variação esgotada não tira o produto do ar; todas fora do ar tira", () => {
    const fora = new Map([
      ["a1", prod({ id: "a1", status: "INATIVO" })],
      ["a2", prod({ id: "a2", status: "INATIVO" })],
    ]);
    expect(calcularAtualizacaoPorVariacao(linha({ variants }), apis, off).patch.is_active).toBeUndefined();
    expect(calcularAtualizacaoPorVariacao(linha({ variants }), fora, off).patch.is_active).toBe(false);
  });
  it("mantém o c7_variation_id real quando a variação é uma opção dentro do produto da API", () => {
    const vs = [
      { name: "Cor", value: "Azul", c7_product_id: "p1", c7_variation_id: "op-az", stock: 0, stock_managed: true },
      { name: "Cor", value: "Rosa", c7_product_id: "p2", stock: 0, stock_managed: true },
    ];
    const m = new Map([
      ["p1", prod({ id: "p1", variacoes: [{ nome: "Cor", opcoes: [{ id: "op-az", nome: "Azul", estoque: 3 }] }] })],
      ["p2", prod({ id: "p2", estoque: { disponivel: true, quantidade: 2 } })],
    ]);
    const r = calcularAtualizacaoPorVariacao(linha({ stock_quantity: 0, variants: vs }), m, off);
    expect(r.patch.stock_quantity).toBe(5);
    expect(r.patch.variants).toEqual([{ ...vs[0], stock: 3 }, { ...vs[1], stock: 2 }]);
  });
  it("sem mudança não grava variants nem vai ao ML", () => {
    const vs = [
      { name: "Tamanho", value: "1TB", c7_product_id: "a1", stock: 4, stock_managed: true },
      { name: "Tamanho", value: "2TB", c7_product_id: "a2", stock: 0, stock_managed: true },
    ];
    const r = calcularAtualizacaoPorVariacao(linha({ stock_quantity: 4, variants: vs }), apis, off);
    expect(r.patch).toEqual({});
    expect(r.mudouParaMl).toBe(false);
  });
});

describe("custo e revisão por variação (29/12/2026)", () => {
  const on = { travaPrecos: false, agora };
  const t = (value: string, cost_price: number, id: string | null, stock = 5) =>
    ({ name: "Tamanho", value, cost_price, stock, stock_managed: true, ...(id ? { c7_product_id: id } : {}) });
  const mapa = (precos: Record<string, number>) => new Map(Object.entries(precos).map(([id, preco]) => [id, prod({ id, preco, estoque: { disponivel: true, quantidade: 5 } })]));
  const antiga = (custo_atual: number, custo_api: number) => ({ custo_atual, custo_api, diferenca_pct: Math.round((custo_api / custo_atual - 1) * 100), detectado_em: "2026-12-28T00:00:00Z" });
  const custos = (p: Record<string, unknown>) => (p.variants as Array<{ cost_price: number }>).map((v) => v.cost_price);

  // Custos do catálogo em 29/12; preços da C7 informados pelo dono (o resto mantém o de hoje).
  it("SanDisk, SSD e HD saem da revisão sozinhos, sem o custo da variação mais cara", () => {
    const sandisk = calcularAtualizacaoPorVariacao(linha({ cost_price: 30, c7_preco_revisao: antiga(30, 123), variants: [t("16GB", 30, null, 0), t("64GB", 99, "a"), t("128GB", 129, "b"), t("32GB", 36.99, "c"), t("8GB", 35, "d")] }), mapa({ a: 87, b: 123, c: 36.99, d: 35 }), on);
    expect(sandisk.revisao).toBeNull();
    expect(sandisk.patch).toMatchObject({ c7_preco_revisao: null, cost_price: 35 });
    expect(custos(sandisk.patch)).toEqual([30, 87, 123, 36.99, 35]);
    const ssd = calcularAtualizacaoPorVariacao(linha({ cost_price: 380, c7_preco_revisao: antiga(380, 760), variants: [t("240GB", 380, "a"), t("480GB", 570, "b"), t("960GB", 880, "c")] }), mapa({ a: 365, b: 570, c: 760 }), on);
    expect(ssd.patch).toMatchObject({ c7_preco_revisao: null, cost_price: 365 });
    const hd = calcularAtualizacaoPorVariacao(linha({ cost_price: 645, c7_preco_revisao: antiga(645, 1150), variants: [t("1TB", 645, "a"), t("4TB", 950, "b"), t("2TB", 730, "c")] }), mapa({ a: 680, b: 1150, c: 730 }), on);
    expect(hd.patch).toMatchObject({ c7_preco_revisao: null, cost_price: 680 });
  });
  it("só a variação que passou de 30% fica segurada; as outras atualizam", () => {
    const vs = [t("P", 100, "a"), t("G", 200, "b")];
    const r = calcularAtualizacaoPorVariacao(linha({ cost_price: 100, variants: vs }), mapa({ a: 110, b: 340 }), on);
    expect(r.revisao).toEqual({ custo_atual: 200, custo_api: 340, diferenca_pct: 70, detectado_em: agora, variacao: "G" });
    expect(ligacaoSuspeita(r.patch.c7_preco_revisao)).toBe(true);
    expect(custos(r.patch)).toEqual([110, 200]);
    expect(r.patch.cost_price).toBe(110);
    expect(r.variacaoCusto).toBeCloseTo(0.1);
    const ok = calcularAtualizacaoPorVariacao(linha({ cost_price: 100, variants: vs, c7_preco_revisao: { ...r.revisao, aprovar: true } }), mapa({ a: 110, b: 340 }), on);
    expect(custos(ok.patch)).toEqual([110, 340]);
    expect(ok.patch).toMatchObject({ cost_price: 110, c7_preco_revisao: null });
  });
  it("com a mais barata em revisão, o custo do produto não pula para a outra", () => {
    const r = calcularAtualizacaoPorVariacao(linha({ cost_price: 30, variants: [t("P", 30, "a"), t("G", 100, "b")] }), mapa({ a: 90, b: 105 }), on);
    expect(r.revisao?.variacao).toBe("P");
    expect(r.patch.cost_price).toBeUndefined();
    expect(custos(r.patch)).toEqual([30, 105]);
  });
  it("aumento vale mais que queda na hora de decidir a suspeita", () => {
    const r = calcularAtualizacaoPorVariacao(linha({ cost_price: 100, variants: [t("P", 100, "a"), t("G", 100, "b")] }), mapa({ a: 10, b: 165 }), on);
    expect(r.revisao).toMatchObject({ variacao: "G", diferenca_pct: 65 });
  });
  it("trava em massa segura todas as variações e não limpa a revisão", () => {
    const r = calcularAtualizacaoPorVariacao(linha({ cost_price: 100, c7_preco_revisao: antiga(100, 200), variants: [t("P", 100, "a"), t("G", 200, "b")] }), mapa({ a: 110, b: 210 }), { ...on, travaPrecos: true });
    expect(r.custoSegurado).toBe(true);
    expect(r.patch).toEqual({});
  });
  it("o anúncio da variação usa o custo dela, ligada por opção ou por produto", () => {
    const vs = [t("64GB", 99, "a"), { ...t("32GB", 36.99, null), c7_variation_id: "o" }, t("16GB", 30, null)];
    expect([custoDaVariante(vs, "64gb"), custoDaVariante(vs, "32GB"), custoDaVariante(vs, "16GB")]).toEqual([99, 36.99, null]);
  });
});

describe("estoque por variação quando a C7 troca os ids das opções (29/12/2026)", () => {
  const on = { travaPrecos: false, agora };
  type V = Record<string, unknown>;
  const v = (value: string, id: string | null, stock: number, o: V = {}): V => ({ name: "Cor", value, stock, stock_managed: true, ...(id ? { c7_variation_id: id } : {}), ...o });
  const api = (quantidade: number, opcoes: Array<[string, string, number, string?]>) => prod({
    preco: 21, estoque: { disponivel: quantidade > 0, quantidade },
    variacoes: opcoes.length ? [{ nome: "Cor", opcoes: opcoes.map(([id, nome, estoque, sku]) => ({ id, nome, estoque, sku: sku ?? null })) }] : [],
  });
  const vs = (r: { patch: V }) => r.patch.variants as V[];
  const resumo = (r: { patch: V }) => vs(r).map((x) => [x.c7_variation_id ?? null, x.stock, x.stock_managed]);

  it("fone FT-1101: produto zerado zera as cores com id velho, religadas pelo nome", () => {
    const r = calcularAtualizacao(linha({ stock_quantity: 0, variants: [v("Branco", "velho-b", 48), v("Bege", "velho-g", 49)] }), api(0, [["novo-b", "Branco", 0], ["novo-g", "Bege", 0]]), on);
    expect(resumo(r)).toEqual([["novo-b", 0, true], ["novo-g", 0, true]]);
    expect(r).toMatchObject({ religadas: 2, semOpcao: [], mudouParaMl: true });
    expect(estoqueDaVariante(vs(r), "Bege")).toBe(0);
  });
  it("estrela ponteira: cor que nunca foi ligada também zera, e volta junto com o produto", () => {
    const r = calcularAtualizacao(linha({ stock_quantity: 0, variants: [v("Vermelho", null, 1), v("Dourado", "d", 0)] }), api(0, [["d", "Dourado", 0]]), on);
    expect(resumo(r)).toEqual([[null, 0, false], ["d", 0, true]]);
    expect(r.semOpcao).toEqual(["Vermelho"]);
    expect(estoqueDaVariante(vs(r), "Vermelho") ?? 0).toBe(0);
    const volta = calcularAtualizacao(linha({ stock_quantity: 0, variants: vs(r) }), api(30, [["d", "Dourado", 30]]), on);
    expect(resumo(volta)).toEqual([[null, 30, false], ["d", 30, true]]);
  });
  it("produto em estoque: cada cor religada fica com o número da sua opção", () => {
    const r = calcularAtualizacao(linha({ stock_quantity: 47, variants: [v("Dourado", "x1", 0), v("Vermelho", "x2", 0)] }), api(47, [["n1", "Dourado", 47], ["n2", "Vermelho", 0]]), on);
    expect(resumo(r)).toEqual([["n1", 47, true], ["n2", 0, true]]);
  });
  it("todas as opções em zero com o produto em estoque: não pausa, segue o produto; negativo é zero de verdade", () => {
    const variants = [v("Preto", "x1", 100), v("Rosa", "n2", 0)];
    expect(resumo(calcularAtualizacao(linha({ stock_quantity: 28, variants }), api(28, [["n1", "Preto", 0], ["n2", "Rosa", 0]]), on))).toEqual([["n1", 28, false], ["n2", 28, false]]);
    expect(resumo(calcularAtualizacao(linha({ stock_quantity: 28, variants }), api(28, [["n1", "Preto", -4], ["n2", "Rosa", 0]]), on))).toEqual([["n1", 0, true], ["n2", 0, true]]);
  });
  it("opção que não existe mais na C7: zerada continua zerada; com número velho segue o produto", () => {
    const r = calcularAtualizacao(linha({ stock_quantity: 5, variants: [v("Azul", "x", 100), v("Cinza", "y", 0), v("Preto", "p", 5)] }), api(5, [["p", "Preto", 5]]), on);
    expect(resumo(r)).toEqual([["x", 5, false], ["y", 0, true], ["p", 5, true]]);
    expect(r.semOpcao).toEqual(["Azul", "Cinza"]);
  });
  it("SKU dividido entre as cores não liga: sobrar uma opção só não puxa todas para ela", () => {
    const variants = [v("Azul", "x", 9, { sku: "CAPA" }), v("Preto", "y", 9, { sku: "CAPA" })];
    const r = calcularAtualizacao(linha({ variants }), api(10, [["n", "Preto", 10, "CAPA"]]), on);
    expect(vs(r).map((x) => x.c7_variation_id)).toEqual(["x", "n"]);
  });
  it("não rouba a opção que já é de outra variação, nem escolhe entre duas iguais", () => {
    const r = religarVariacoes([v("Preto", "p", 1), v("preto", "velho", 1), v("Azul", null, 1)], api(5, [["p", "Preto", 5], ["a1", "Azul", 1], ["a2", "Azul", 1]]));
    expect(r.map((x) => x.c7_variation_id ?? null)).toEqual(["p", "velho", null]);
  });
  it("trava de estoque em massa segura o número também na variação sem opção", () => {
    const r = calcularAtualizacao(linha({ variants: [v("Azul", "x", 9), v("Preto", "y", 9)] }), api(0, [["n", "Preto", 0]]), { ...on, travaEstoque: true });
    expect(resumo(r)).toEqual([["x", 9, true], ["n", 9, true]]);
    expect(r.mudouParaMl).toBe(false);
  });
  it("segunda rodada igual não grava nada", () => {
    const a = api(28, [["n1", "Preto", 0]]);
    const r = calcularAtualizacao(linha({ stock_quantity: 28, cost_price: 21, variants: [v("Preto", "x1", 100), v("Rosa", null, 100)] }), a, on);
    expect(calcularAtualizacao(linha({ stock_quantity: 28, cost_price: 21, variants: vs(r) }), a, on).patch).toEqual({});
  });
  it("ligado por variação: religa a opção dentro do produto da API de cada uma", () => {
    const variants = [v("Azul", "velho", 9, { c7_product_id: "p1" }), v("Rosa", null, 2, { c7_product_id: "p2" })];
    const r = calcularAtualizacaoPorVariacao(linha({ stock_quantity: 5, variants }), new Map([
      ["p1", { ...api(3, [["novo", "Azul", 3]]), id: "p1" }], ["p2", { ...api(2, []), id: "p2" }],
    ]), on);
    expect(resumo(r)).toEqual([["novo", 3, true], [null, 2, true]]);
    expect(r.religadas).toBe(1);
  });
});

describe("tabela de preço da C7 não é variação (29/12/2026)", () => {
  const faixas = [["Compra", "Atacado", 55], ["Compra", "Dropshipping", 60], ["Compra", "Grupo Vip", 54], ["Compra", "35", 35]]
    .map(([name, value, cost_price]) => ({ name, value, cost_price }));
  const carregador = prod({ preco: 50, estoque: { disponivel: true, quantidade: 8 } });
  it("vira produto sem variação, com o custo da API", () => {
    const r = calcularAtualizacao(linha({ cost_price: 50, variants: faixas }), carregador, { travaPrecos: false, agora });
    expect(r.patch.variants).toEqual([]);
    expect(r.patch.cost_price).toBeUndefined();
    expect(r.patch.stock_quantity).toBe(8);
    expect(calcularAtualizacao(linha({ cost_price: 50, stock_quantity: 8, variants: [] }), carregador, { travaPrecos: false, agora }).patch).toEqual({});
  });
  it("com cor de verdade junto, só a faixa sai", () => {
    const cor = { name: "Cor", value: "Azul", c7_product_id: "a1", stock: 1, stock_managed: true };
    const r = calcularAtualizacaoPorVariacao(linha({ variants: [faixas[0], cor] }), new Map([["a1", prod({ id: "a1" })]]), { travaPrecos: false, agora, usarPrecoApi: false });
    expect(r.patch.variants).toEqual([{ ...cor, stock: 10 }]);
  });
});

describe("custo do produto puxado pela troca de variação (kit beyblade, 29/12/2026)", () => {
  const api = prod({ preco: 29, variacoes: [{ nome: "Modelo", opcoes: [{ id: "k", nome: "Kit 4", preco: 29, estoque: 5 }] }] });
  const l = linha({ cost_price: 17.5, variants: [{ name: "Modelo", value: "Kit 4", c7_variation_id: "k", cost_price: 35 }] });
  const opts = { travaPrecos: false, agora };
  it("17,50 → 29,00 espera a revisão; estoque continua atualizando", () => {
    const r = calcularAtualizacao(l, api, opts);
    expect(r.patch.cost_price).toBeUndefined();
    expect(r.revisao).toMatchObject({ custo_atual: 17.5, custo_api: 29 });
    expect(r.patch.variants).toMatchObject([{ stock: 5 }]);
  });
  it("aprovado pelo admin, o custo passa", () => {
    const r = calcularAtualizacao({ ...l, c7_preco_revisao: { ...calcularAtualizacao(l, api, opts).revisao!, aprovar: true } }, api, opts);
    expect(r.patch.cost_price).toBe(29);
  });
  it("mudança pequena segue direto", () => {
    expect(calcularAtualizacao({ ...l, cost_price: 27 }, api, opts).patch.cost_price).toBe(29);
  });
});
