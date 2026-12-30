import { describe, expect, it } from "vitest";
import { atualizarProduto, avisoParaRevisar, separarFila, type ItemDaFila, type ProdutoAtual } from "./filaContaVendedor.ts";

const agora = Date.parse("2026-12-29T12:00:00Z");
const dias = (n: number) => new Date(agora - n * 864e5).toISOString();
const item = (id: string, user_id: string, d: number, extra: Partial<ItemDaFila> = {}): ItemDaFila =>
  ({ id, user_id, product_id: "p", title: id, created_at: dias(d), retomar_em: null, seller_ready_at: null, ...extra });
const prod = (extra: Partial<ProdutoAtual> = {}): ProdutoAtual =>
  ({ id: "p", external_id: "e", is_active: true, is_blocked: false, stock_quantity: 7, cost_price: 30, variants: null, ...extra });
const cor = (value: string, stock: number, cost_price?: number) => ({ name: "Cor", value, stock, stock_managed: true, cost_price });

describe("separarFila", () => {
  const comPlano = new Set(["a", "b"]);
  it("recente publica, antigo revisa, sem plano não entra em nada", () => {
    const r = separarFila([item("novo", "a", 29), item("velho", "b", 31), item("x", "sem", 2), item("y", "sem", 90)], comPlano, agora);
    expect([r.publicar.map((i) => i.id), r.revisar.map((i) => i.id)]).toEqual([["novo"], ["velho"]]);
  });
  it("quem acabou de ser conferido vai para o fim e quem espera fica de fora", () => {
    const l = [item("conferido", "a", 20, { seller_ready_at: dias(0) }), item("nunca", "a", 1), item("espera", "b", 1, { retomar_em: dias(-1) })];
    expect(separarFila(l, comPlano, agora).publicar.map((i) => i.id)).toEqual(["nunca", "conferido"]);
    expect(separarFila(l, comPlano, agora, true).publicar).toHaveLength(3);
  });
});

describe("atualizarProduto", () => {
  it("custo subiu: preço sobe na mesma proporção, com o estoque de hoje", () => {
    expect(atualizarProduto({ price: 50, cost_price: 25, available_quantity: 99 }, prod()))
      .toMatchObject({ ok: true, anuncios: 1, product: { price: 60, cost_price: 30, available_quantity: 7 } });
  });
  it("custo caiu: mantém o preço que a pessoa escolheu", () => {
    expect(atualizarProduto({ price: 70, cost_price: 35 }, prod())).toMatchObject({ product: { price: 70, cost_price: 30 } });
  });
  it("sem estoque, inativo ou bloqueado não publica", () => {
    for (const p of [prod({ stock_quantity: 0 }), prod({ is_active: false }), prod({ is_blocked: true }), null])
      expect(atualizarProduto({ price: 70, cost_price: 35 }, p)).toEqual({ ok: false, motivo: "indisponivel" });
  });
  it("preço que não cobre o custo de hoje não vai ao ar", () => {
    expect(atualizarProduto({ price: 30 }, prod())).toEqual({ ok: false, motivo: "sem_margem" });
    expect(atualizarProduto({ price: 50, cost_price: 30 }, prod({ variants: [cor("Azul", 1, 30), cor("Ouro", 1, 55)] }))).toEqual({ ok: false, motivo: "sem_margem" });
  });
  it("opção escolhida sem estoque sai; as outras seguem", () => {
    const g = { price: 60, cost_price: 30, selected_options: [{ chave: "Cor: Azul", preco: 60 }, { chave: "Cor: Preto", preco: 60 }] };
    const r = atualizarProduto(g, prod({ variants: [cor("Azul", 0), cor("Preto", 4)] }));
    expect(r).toMatchObject({ ok: true, anuncios: 1, product: { selected_options: [{ chave: "Cor: Preto", preco: 60 }] } });
    expect(atualizarProduto(g, prod({ variants: [cor("Azul", 0), cor("Preto", 0)] }))).toEqual({ ok: false, motivo: "indisponivel" });
  });
});

it("um aviso por vendedor", () => {
  expect(avisoParaRevisar("a", [item("1", "a", 40)]).action_url).toBe("/dashboard/catalogo/p");
  const v = avisoParaRevisar("a", ["1", "2", "3", "4"].map((i) => item(i, "a", 40)));
  expect(v.action_url).toBe("/dashboard/catalogo");
  expect(v.message).toContain("e mais 1");
});
