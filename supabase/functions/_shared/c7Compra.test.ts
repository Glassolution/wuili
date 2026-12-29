import { describe, expect, it } from "vitest";
import { chaveDaCompra, depoisDoCorteFlex, desfechoDoErro, ehFlex, itensParaC7, quantoFalta } from "./c7Compra";

describe("chave da compra (uma por envio)", () => {
  it("carrinho: duas vendas no mesmo envio viram uma compra", () => {
    const a = chaveDaCompra({ shipmentId: 444, packId: "2000001", orderIds: ["11", "12"] });
    const b = chaveDaCompra({ shipmentId: "444", packId: "2000001", orderIds: ["12"] });
    expect(a.chave).toBe("ml-envio-444");
    expect(b.chave).toBe(a.chave);
    expect(a.idempotencyKey).toBe("velo-ml-envio-444");
    expect(a.pedidoExterno).toBe("2000001");
    expect(a.envioId).toBe("444");
  });
  it("venda sozinha usa o número da venda como pedido externo", () => {
    expect(chaveDaCompra({ shipmentId: "9", orderIds: [55] })).toMatchObject({ chave: "ml-envio-9", pedidoExterno: "55" });
  });
  it("sem envio: pack, depois pedido", () => {
    expect(chaveDaCompra({ packId: "P1", orderIds: ["1", "2"] }).chave).toBe("ml-pack-P1");
    expect(chaveDaCompra({ orderIds: ["7"] }).chave).toBe("ml-pedido-7");
  });
  it("várias vendas sem envio nem pack em comum não viram uma compra", () => {
    expect(() => chaveDaCompra({ orderIds: ["1", "2"] })).toThrow();
    expect(() => chaveDaCompra({ orderIds: [] })).toThrow();
  });
});

describe("itens para a C7", () => {
  const item = (o: Partial<Parameters<typeof itensParaC7>[0][number]>) =>
    ({ ml_order_id: "1", titulo: "Mouse", quantidade: 1, c7_product_id: "p1", c7_variation_id: null, ...o });
  it("item não ligado: não compra pela API e não divide o envio", () => {
    const r = itensParaC7([item({}), item({ ml_order_id: "2", titulo: "Cabo", c7_product_id: null })]);
    expect(r).toEqual({ ok: false, motivo: "item_nao_ligado", titulos: ["Cabo"] });
  });
  it("soma itens iguais e manda a variação", () => {
    const r = itensParaC7([item({ quantidade: 2 }), item({ ml_order_id: "2" }), item({ c7_product_id: "p2", c7_variation_id: "o9" })]);
    expect(r).toEqual({ ok: true, itens: [{ produto_id: "p1", quantidade: 3 }, { produto_id: "p2", variacao_id: "o9", quantidade: 1 }] });
  });
  it("quantidade inválida e vazio", () => {
    expect(itensParaC7([item({ quantidade: 0 })]).ok).toBe(false);
    expect(itensParaC7([item({ quantidade: 101 })]).ok).toBe(false);
    expect(itensParaC7([])).toMatchObject({ ok: false, motivo: "sem_itens" });
  });
});

describe("erros do POST /pedidos", () => {
  it("classifica os códigos do OpenAPI", () => {
    expect(desfechoDoErro(409, "pedido_ja_pago")).toBe("ja_paga");
    expect(desfechoDoErro(409, "estoque_insuficiente")).toBe("sem_estoque");
    expect(desfechoDoErro(402, "saldo_insuficiente")).toBe("sem_saldo_c7");
    expect(desfechoDoErro(422, "limite_gasto_excedido")).toBe("limite_gasto");
    expect(desfechoDoErro(429, "limite_excedido")).toBe("tentar_de_novo");
    expect(desfechoDoErro(0, "rede")).toBe("tentar_de_novo");
    expect(desfechoDoErro(502, "http_502")).toBe("tentar_de_novo");
    expect(desfechoDoErro(409, "idempotency_key_reutilizada")).toBe("idempotencia");
    expect(desfechoDoErro(400, "corpo_invalido")).toBe("recusado");
  });
  it("409 desconhecido conta como já paga (não reembolsa sozinho; admin confere)", () => {
    expect(desfechoDoErro(409, "outro")).toBe("ja_paga");
  });
});

describe("FLEX e valores", () => {
  it("self_service é FLEX", () => {
    expect(ehFlex("self_service")).toBe(true);
    expect(ehFlex("cross_docking")).toBe(false);
    expect(ehFlex(null)).toBe(false);
  });
  it("corte do FLEX no horário de São Paulo", () => {
    expect(depoisDoCorteFlex(new Date("2026-12-18T16:59:00Z"))).toBe(false); // sex 13:59
    expect(depoisDoCorteFlex(new Date("2026-12-18T17:00:00Z"))).toBe(true); // sex 14:00
    expect(depoisDoCorteFlex(new Date("2026-12-19T14:59:00Z"))).toBe(false); // sáb 11:59
    expect(depoisDoCorteFlex(new Date("2026-12-19T15:00:00Z"))).toBe(true); // sáb 12:00
    expect(depoisDoCorteFlex(new Date("2026-12-20T12:00:00Z"))).toBe(true); // domingo
  });
  it("quanto falta considera saldo e saldo negativo", () => {
    expect(quantoFalta(30, 12.5)).toBe(17.5);
    expect(quantoFalta(30, 40)).toBe(0);
    expect(quantoFalta(30, -5)).toBe(35);
  });
});

import { ligacaoDoItem, vendaAindaAtiva } from "./c7Compra";

describe("ligação do item vendido", () => {
  const prod = (variants: unknown[], extra: Record<string, unknown> = {}) =>
    ({ c7_link_status: "ligado", c7_product_id: "P", c7_preco_revisao: null, c7_variacoes_ok: null, variants, ...extra });
  it("produto sem variação usa o produto da API", () => {
    expect(ligacaoDoItem(prod([]), null)).toEqual({ c7_product_id: "P", c7_variation_id: null });
    expect(ligacaoDoItem(prod([{ name: "Compra", value: "Atacado" }]), null)).toEqual({ c7_product_id: "P", c7_variation_id: null });
  });
  it("não ligado ou em revisão: sem ligação", () => {
    expect(ligacaoDoItem(prod([], { c7_link_status: "revisao" }), null)).toBeNull();
    expect(ligacaoDoItem(null, null)).toBeNull();
  });
  it("ligado a um produto com opções: manda a opção da variação vendida", () => {
    const p = prod([{ name: "Cor", value: "Preto", c7_variation_id: "o1" }, { name: "Cor", value: "Branco", c7_variation_id: "o2" }]);
    expect(ligacaoDoItem(p, "Branco")).toEqual({ c7_product_id: "P", c7_variation_id: "o2" });
    expect(ligacaoDoItem(p, "Branco / Único")).toEqual({ c7_product_id: "P", c7_variation_id: "o2" });
  });
  it("2+ variações sem a variação vendida ou sem casar: nada no chute", () => {
    const p = prod([{ name: "Cor", value: "Preto" }, { name: "Cor", value: "Branco" }]);
    expect(ligacaoDoItem(p, null)).toBeNull();
    expect(ligacaoDoItem(p, "Azul")).toBeNull();
  });
  it("ligado por variação: cada variação no seu produto; sem par = sem ligação", () => {
    const p = prod([
      { name: "Tamanho", value: "16GB" },
      { name: "Tamanho", value: "32GB", c7_product_id: "A32" },
      { name: "Tamanho", value: "64GB", c7_product_id: "A64", c7_variation_id: "x" },
    ], { c7_product_id: "A32" });
    expect(ligacaoDoItem(p, "64GB")).toEqual({ c7_product_id: "A64", c7_variation_id: "x" });
    expect(ligacaoDoItem(p, "32GB")).toEqual({ c7_product_id: "A32", c7_variation_id: null });
    expect(ligacaoDoItem(p, "16GB")).toBeNull();
  });
  it("uma variação real só dispensa a variação vendida", () => {
    expect(ligacaoDoItem(prod([{ name: "Cor", value: "Sortida", c7_variation_id: "o5" }]), null))
      .toEqual({ c7_product_id: "P", c7_variation_id: "o5" });
  });
});

describe("venda ainda ativa", () => {
  it("paga e não despachada", () => {
    expect(vendaAindaAtiva("paid", "ready_to_ship")).toBe(true);
    expect(vendaAindaAtiva("paid", null)).toBe(true);
    expect(vendaAindaAtiva("paid", "shipped")).toBe(false);
    expect(vendaAindaAtiva("cancelled", "ready_to_ship")).toBe(false);
    expect(vendaAindaAtiva("paid", "cancelled")).toBe(false);
  });
});
