import { describe, it, expect } from "vitest";
import { afetouUmaLinha, ativoNaApi, calcularAtualizacao, calcularAtualizacaoPorVariacao, precosDoScraperNasVariantes, FILTRO_NAO_LIGADO, custoDaApi, estoqueDaApi, listagemConfiavel, travaEmMassa, travaEstoqueEmMassa } from "./c7Sync";
import type { C7Produto } from "./c7Link";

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
  it("custo do produto é o maior preço entre as variações ligadas", () => {
    expect(custoDaApi(api, variantes)).toEqual({ custo: 129, porVariacao: true });
  });
  it("sem variação ligada usa o preço do produto", () => {
    expect(custoDaApi(api, [])).toEqual({ custo: 30, porVariacao: false });
  });
  it("grava preço e estoque de cada variação", () => {
    const r = calcularAtualizacao(linha({ cost_price: 120, variants: variantes }), api, { travaPrecos: false, agora });
    expect(r.patch.cost_price).toBe(129);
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
      variants[0],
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
