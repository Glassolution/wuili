import { describe, it, expect } from "vitest";
import {
  ehVariacaoDeFaixa,
  gtinValido,
  indexarC7,
  ligarProduto,
  ligarVariacoes,
  preservarIdsDeVariacao,
  type C7Produto,
} from "./c7Link";

const api: C7Produto[] = [
  { id: "cm-a", nome: "Mouse Gamer RGB 7200 DPI", preco: 14.5, gtin: "7891234567895" },
  { id: "cm-b", nome: "Fone Bluetooth P47", preco: 30, gtin: "7890000000017" },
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

describe("ligarProduto (ordem id → GTIN → nome+preço)", () => {
  it("liga pelo id da C7 Drop quando ele existe na API", () => {
    expect(ligarProduto({ external_id: "x", c7drop_id: "cm-a" }, idx)).toEqual({ status: "ligado", metodo: "id", c7_product_id: "cm-a" });
  });
  it("liga pelo GTIN único", () => {
    expect(ligarProduto({ external_id: "x", c7drop_id: "outro", gtin: "7890000000017" }, idx)).toMatchObject({ metodo: "gtin", c7_product_id: "cm-b" });
  });
  it("GTIN repetido na API não liga", () => {
    expect(ligarProduto({ external_id: "x", gtin: "7890000000024" }, idx)).toMatchObject({ status: "revisao" });
  });
  it("GTIN repetido na Velo não liga", () => {
    const r = ligarProduto({ external_id: "x", gtin: "7890000000017" }, idx, new Set(["7890000000017"]));
    expect(r.status).toBe("revisao");
  });
  it("nome igual com preço próximo liga; preço distante vai para revisão", () => {
    expect(ligarProduto({ external_id: "x", nome_c7: "mouse gamer rgb 7200 dpi", preco_c7: 17.5 }, idx)).toMatchObject({ metodo: "nome_preco" });
    expect(ligarProduto({ external_id: "x", nome_c7: "Mouse Gamer RGB 7200 DPI", preco_c7: 40 }, idx)).toEqual({ status: "revisao", motivo: "nome_igual_preco_distante" });
  });
  it("nome repetido na API não liga", () => {
    expect(ligarProduto({ external_id: "x", nome_c7: "Cabo USB-C 2m", preco_c7: 8 }, idx)).toEqual({ status: "revisao", motivo: "nome_repetido_na_api" });
  });
  it("sem nada em comum vai para revisão", () => {
    expect(ligarProduto({ external_id: "x", nome_c7: "Outro produto" }, idx)).toEqual({ status: "revisao", motivo: "sem_correspondencia" });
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
