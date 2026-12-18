import { describe, it, expect } from "vitest";
import {
  ehVariacaoDeFaixa,
  gtinValido,
  indexarC7,
  ligarProduto,
  ligarVariacoes,
  preservarIdsDeVariacao,
  repetidosNaVelo,
  sugerirPorNome,
  type C7Produto,
} from "./c7Link";

const api: C7Produto[] = [
  { id: "cm-a", nome: "Mouse Gamer RGB 7200 DPI", preco: 14.5, gtin: "7891234567895", sku: "MOU-7200" },
  { id: "cm-b", nome: "Fone Bluetooth P47", preco: 30, gtin: "7890000000017", sku: "FONE-P47" },
  { id: "cm-c", nome: "Cabo USB-C 2m", preco: 8, gtin: "7890000000024" },
  { id: "cm-d", nome: "Cabo USB-C 2m", preco: 9, gtin: "7890000000024" },
  {
    id: "cm-e",
    nome: "Pendrive SanDisk",
    preco: 30,
    variacoes: [
      { nome: "Compra", opcoes: [{ id: "f1", nome: "Atacado" }, { id: "f2", nome: "Grupo Vip" }] },
      { nome: "Capacidade", opcoes: [{ id: "o32", nome: "32GB", sku: "SD-32" }, { id: "o128", nome: "128GB", sku: "SD-128" }] },
    ],
  },
];
const idx = indexarC7(api);

describe("variação falsa de faixa de preço", () => {
  it("reconhece Compra: Atacado/Dropshipping/Grupo Vip", () => {
    expect(ehVariacaoDeFaixa("Compra", "Atacado")).toBe(true);
    expect(ehVariacaoDeFaixa("Compra", "Dropshipping")).toBe(true);
    expect(ehVariacaoDeFaixa("Compra", "Grupo Vip")).toBe(true);
    expect(ehVariacaoDeFaixa("Tipo", "GRUPO VIP")).toBe(true);
  });
  it("não confunde variação de verdade", () => {
    expect(ehVariacaoDeFaixa("Cor", "Preto")).toBe(false);
    expect(ehVariacaoDeFaixa("Capacidade", "128GB")).toBe(false);
  });
});

describe("gtinValido", () => {
  it("aceita 8/12/13/14 dígitos e rejeita zeros e lixo", () => {
    expect(gtinValido("7891234567895")).toBe("7891234567895");
    expect(gtinValido("0000000000000")).toBeNull();
    expect(gtinValido("123")).toBeNull();
    expect(gtinValido(null)).toBeNull();
  });
});

describe("ligarProduto (só GTIN e SKU)", () => {
  it("GTIN único dos dois lados liga", () => {
    expect(ligarProduto({ external_id: "x", gtin: "7890000000017" }, idx)).toEqual({ status: "ligado", metodo: "gtin", c7_product_id: "cm-b" });
  });
  it("GTIN e SKU concordando liga como gtin_sku", () => {
    expect(ligarProduto({ external_id: "x", gtin: "7891234567895", sku: "mou-7200" }, idx)).toMatchObject({ metodo: "gtin_sku", c7_product_id: "cm-a" });
  });
  it("GTIN e SKU apontando para produtos diferentes vai para revisão", () => {
    expect(ligarProduto({ external_id: "x", gtin: "7891234567895", sku: "FONE-P47" }, idx)).toEqual({ status: "revisao", motivo: "gtin_e_sku_divergem" });
  });
  it("GTIN repetido na API ou na Velo não liga", () => {
    expect(ligarProduto({ external_id: "x", gtin: "7890000000024" }, idx).status).toBe("revisao");
    const rep = { gtins: new Set(["7890000000017"]), skus: new Set<string>() };
    expect(ligarProduto({ external_id: "x", gtin: "7890000000017" }, idx, rep).status).toBe("revisao");
  });
  it("SKU do produto liga sem GTIN", () => {
    expect(ligarProduto({ external_id: "x", sku: "FONE-P47" }, idx)).toMatchObject({ metodo: "sku", c7_product_id: "cm-b" });
  });
  it("SKU de variação liga ao produto da API que tem a opção", () => {
    expect(ligarProduto({ external_id: "x", skus_variacoes: ["SD-128", "SD-32"] }, idx)).toMatchObject({ metodo: "sku", c7_product_id: "cm-e" });
  });
  it("SKUs apontando para produtos diferentes vão para revisão", () => {
    expect(ligarProduto({ external_id: "x", sku: "FONE-P47", skus_variacoes: ["SD-128"] }, idx)).toEqual({ status: "revisao", motivo: "skus_apontam_para_produtos_diferentes" });
  });
  it("SKU repetido em dois produtos Velo não liga", () => {
    const produtos = [{ external_id: "a", sku: "FONE-P47" }, { external_id: "b", sku: "fone-p47" }];
    const rep = repetidosNaVelo(produtos);
    expect(ligarProduto(produtos[0], idx, rep)).toEqual({ status: "revisao", motivo: "sem_gtin+sku_repetido_na_velo" });
  });
  it("nome + preço nunca liga; vira só sugestão", () => {
    expect(ligarProduto({ external_id: "x" }, idx)).toEqual({ status: "revisao", motivo: "sem_gtin+sem_sku" });
    expect(sugerirPorNome("mouse gamer rgb 7200 dpi", 17.5, idx)).toBe("cm-a");
    expect(sugerirPorNome("Mouse Gamer RGB 7200 DPI", 40, idx)).toBeNull();
    expect(sugerirPorNome("Cabo USB-C 2m", 8, idx)).toBeNull();
  });
});

describe("ligarVariacoes", () => {
  it("ignora faixa de preço e liga por SKU ou por nome", () => {
    const r = ligarVariacoes(
      [
        { name: "Compra", value: "Atacado" },
        { name: "Capacidade", value: "128GB", sku: "sd-128" },
        { name: "Capacidade", value: "32GB" },
        { name: "Capacidade", value: "64GB" },
      ],
      api[4],
    );
    expect(r.map((x) => [x.falsa, x.c7_variation_id, x.metodo])).toEqual([
      [true, null, null],
      [false, "o128", "sku"],
      [false, "o32", "nome"],
      [false, null, null],
    ]);
  });
  it("aceita dimensão com outro nome quando o valor é único", () => {
    const r = ligarVariacoes([{ name: "Tamanho", value: "32GB" }], api[4]);
    expect(r[0].c7_variation_id).toBe("o32");
  });
});

describe("preservarIdsDeVariacao (scraper reescreve variants)", () => {
  const antigas = [
    { name: "Cor", value: "Preto", sku: "A-P", c7_variation_id: "v1" },
    { name: "Cor", value: "Azul", sku: null, c7_variation_id: "v2" },
    { name: "Cor", value: "Rosa", sku: null },
  ];
  it("mantém o id por SKU e por nome+valor", () => {
    const novas = [
      { name: "Cor", value: "Preto", sku: "A-P", stock: 3 },
      { name: "cor", value: "azul", sku: null, stock: 1 },
      { name: "Cor", value: "Rosa", sku: null, stock: 0 },
    ];
    expect(preservarIdsDeVariacao(novas, antigas).map((v) => (v as { c7_variation_id?: string }).c7_variation_id)).toEqual(["v1", "v2", undefined]);
  });
  it("aceita JSON em texto e não quebra com antigas vazias", () => {
    const novas = [{ name: "Cor", value: "Preto", sku: "A-P" }];
    expect(preservarIdsDeVariacao(novas, JSON.stringify(antigas))[0]).toMatchObject({ c7_variation_id: "v1" });
    expect(preservarIdsDeVariacao(novas, null)).toBe(novas);
  });
  it("não sobrescreve um id que a variação nova já trouxe", () => {
    const novas = [{ name: "Cor", value: "Preto", sku: "A-P", c7_variation_id: "novo" }];
    expect(preservarIdsDeVariacao(novas, antigas)[0].c7_variation_id).toBe("novo");
  });
});
