import { describe, expect, it } from "vitest";
import type { C7Produto } from "./c7Link";
import {
  aplicarEscolhas,
  type ApiParaVariacao,
  idsApiDoProduto,
  ligadoPorVariacao,
  ligarPorVariacao,
  principalDe,
  tokensDoNome,
  tokensDoValor,
  variacoesReais,
  type VeloParaVariacao,
} from "./c7Variacao";

const api = (id: string, nome: string, extra: Partial<C7Produto> = {}, imagens: string[] = []): ApiParaVariacao =>
  ({ produto: { id, nome, ...extra }, imagens });
const velo = (title: string, valores: string[], extra: Partial<VeloParaVariacao> = {}): VeloParaVariacao => ({
  external_id: "v1",
  title,
  images: [],
  variants: valores.map((value) => ({ name: "Tamanho", value })),
  ...extra,
});

describe("tokens", () => {
  it("junta número e unidade e usa sinônimos", () => {
    expect(tokensDoValor("1 TB")).toEqual(["1tb"]);
    expect(tokensDoValor("Caixa com 12 Unidades")).toEqual(["caixa", "12un"]);
    expect(tokensDoValor("Lilás")).toEqual(["lilas"]);
    expect([...tokensDoNome("HD Seagate Expansion 128GB")]).toContain("128gb");
    expect(tokensDoNome("SanDisk 128GB").has("8gb")).toBe(false);
  });
  it("ignora variações de faixa", () => {
    const r = variacoesReais([{ name: "Compra", value: "Atacado" }, { name: "Cor", value: "Azul" }, { name: "Cor", value: "" }]);
    expect(r.map((x) => x.value)).toEqual(["Azul"]);
  });
});

describe("ligação por variação", () => {
  it("Seagate 1TB/2TB/4TB: mesmo GTIN, um produto da API por tamanho", () => {
    const v = velo("HD Externo Seagate Expansion", ["1TB", "2TB", "4TB"], { gtin: "7891234567895" });
    const r = ligarPorVariacao(v, [
      api("a1", "HD Externo Seagate Expansion 1TB", { gtin: "7891234567895" }),
      api("a2", "HD Externo Seagate Expansion 2 TB", { gtin: "7891234567895" }),
      api("a4", "HD Externo Seagate Expansion 4TB", { gtin: "7891234567895" }),
      api("x", "Mouse sem fio 2TB"),
    ]);
    expect(r.status).toBe("ligaria");
    if (r.status !== "ligaria") return;
    expect(r.variacoes.map((x) => [x.valor, x.c7_product_id])).toEqual([["1TB", "a1"], ["2TB", "a2"], ["4TB", "a4"]]);
    expect(principalDe(r.variacoes)).toBe("a1");
  });

  it("cores pelo nome-base, sem GTIN", () => {
    const v = { ...velo("Cadeira Gamer VG", []), variants: [{ name: "Cor", value: "Azul" }, { name: "Cor", value: "Vermelho" }] };
    const r = ligarPorVariacao(v, [api("az", "Cadeira Gamer VG Azul"), api("vm", "Cadeira Gamer VG VERMELHO"), api("o", "Mesa Gamer Azul")]);
    expect(r.status).toBe("ligaria");
  });

  it("a variação mais específica ganha (Azul Claro × Azul)", () => {
    const v = { ...velo("Bolsa Térmica", []), variants: [{ name: "Cor", value: "Azul" }, { name: "Cor", value: "Azul Claro" }] };
    const r = ligarPorVariacao(v, [api("a", "Bolsa Térmica Azul"), api("ac", "Bolsa Térmica Azul Claro")]);
    expect(r.status).toBe("ligaria");
    if (r.status === "ligaria") expect(r.variacoes.map((x) => x.c7_product_id)).toEqual(["a", "ac"]);
  });

  it("variação sem candidato não liga nada", () => {
    const v = velo("Árvore de Natal", ["15cm", "25cm"]);
    const r = ligarPorVariacao(v, [api("a", "Árvore de Natal 15 cm")]);
    expect(r).toMatchObject({ status: "nao", motivo: "variacao_sem_candidato" });
  });

  it("dois candidatos para a mesma variação é disputa", () => {
    const v = velo("Árvore de Natal", ["15cm", "25cm"]);
    const r = ligarPorVariacao(v, [api("a", "Árvore de Natal 15cm"), api("b", "Árvore de Natal 25cm"), api("c", "Árvore de Natal Luxo 25cm")]);
    expect(r).toMatchObject({ status: "nao", motivo: "variacao_com_varios_candidatos" });
  });

  it("produto que serve igualmente a duas variações é disputa", () => {
    const v = { ...velo("Pisca Pisca 100 Led", []), variants: [{ name: "Cor", value: "Branco" }, { name: "Cor", value: "Amarelo" }] };
    const r = ligarPorVariacao(v, [api("a", "Pisca Pisca 100 Led Branco e Amarelo")]);
    expect(r.status).toBe("nao");
  });

  it("um produto da API com as opções dentro não é caso de variação", () => {
    const v = { ...velo("Cartão SanDisk", []), variants: [{ name: "Tamanho", value: "32GB" }, { name: "Tamanho", value: "64GB" }] };
    const r = ligarPorVariacao(v, [api("s", "Cartão SanDisk Ultra", {
      variacoes: [{ nome: "Tamanho", opcoes: [{ id: "o32", nome: "32GB" }, { id: "o64", nome: "64GB" }] }],
    })]);
    expect(r.status).toBe("um_produto_com_opcoes");
  });

  it("produto que não é da família não entra", () => {
    const v = velo("Caneta Brush Pen", ["36", "48"]);
    const r = ligarPorVariacao(v, [api("a", "Caneta Brush Pen 36 cores"), api("b", "Lápis de cor 48 cores")]);
    expect(r).toMatchObject({ status: "nao", motivo: "variacao_sem_candidato" });
  });

  it("menos de duas variações reais: fora", () => {
    const v = { ...velo("X", []), variants: [{ name: "Compra", value: "Atacado" }, { name: "Cor", value: "Branco" }] };
    expect(ligarPorVariacao(v, [api("a", "X Branco")])).toMatchObject({ status: "nao", motivo: "sem_variacoes_reais" });
  });
});

describe("ids da API de um produto", () => {
  it("junta o principal e os das variações", () => {
    expect(idsApiDoProduto("p", [{ c7_product_id: "a" }, { c7_product_id: "p" }, {}]).sort()).toEqual(["a", "p"]);
    expect(idsApiDoProduto(null, '[{"c7_product_id":"z"}]')).toEqual(["z"]);
  });
});

describe("ajustes de 18/12", () => {
  it("8G = 8GB", () => {
    expect(tokensDoValor("8G")).toEqual(["8gb"]);
    expect(tokensDoNome("Cartão SanDisk 8 GB").has("8gb")).toBe(true);
  });
  it("maioria casou: liga as que casaram e a sem par fica de fora", () => {
    const v = velo("Cartão de memória SanDisk", ["16GB", "32GB", "64G", "128GB"]);
    const r = ligarPorVariacao(v, [
      api("s32", "Cartão de memória SanDisk 32GB"),
      api("s64", "Cartão de memória SanDisk 64GB"),
      api("s128", "Cartão de memória SanDisk 128GB"),
    ]);
    expect(r.status).toBe("ligaria");
    if (r.status !== "ligaria") return;
    expect(r.variacoes.map((x) => x.c7_product_id)).toEqual(["s32", "s64", "s128"]);
    expect(r.sem_par).toEqual([{ indice: 0, valor: "16GB" }]);
  });
  it("metade sem par não liga", () => {
    const v = velo("Cartão SanDisk", ["16GB", "32GB", "64GB", "128GB"]);
    const r = ligarPorVariacao(v, [api("a", "Cartão SanDisk 32GB"), api("b", "Cartão SanDisk 64GB")]);
    expect(r).toMatchObject({ status: "nao", motivo: "variacao_sem_candidato" });
  });
  it("aplicarEscolhas grava por variação, limpa a ligação antiga e mantém a faixa", () => {
    const vs = [
      { name: "Compra", value: "Atacado" },
      { name: "Cor", value: "Azul", c7_variation_id: "velho", stock: 1 },
      { name: "Cor", value: "Rosa", c7_product_id: "velho", stock: 2 },
    ];
    expect(aplicarEscolhas(vs, [{ indice: 1, c7_product_id: "p1", c7_variation_id: null }])).toEqual([
      { name: "Compra", value: "Atacado" },
      { name: "Cor", value: "Azul", stock: 1, c7_product_id: "p1" },
      { name: "Cor", value: "Rosa", stock: 2 },
    ]);
    expect(ligadoPorVariacao([{ c7_product_id: "x" }])).toBe(true);
    expect(ligadoPorVariacao([{ c7_variation_id: "x" }])).toBe(false);
  });
});
