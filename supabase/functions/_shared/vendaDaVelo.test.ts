import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { pareceDaVelo, separarParecidas } from "./pedidosFora";
import { codigosDoAnuncio, esquecerAnunciosLidos, vendaDaVelo, VendaSemResposta } from "./vendaDaVelo";

type Consulta = { chave: string; item_id: string | null; codigos: string[] };
/** Banco falso: anúncios e códigos da Velo; compras da C7 por venda. */
function banco(p: { anuncios?: string[]; codigos?: string[]; compras?: string[]; erro?: boolean }) {
  return {
    rpc: (_: string, a: { p_itens: Consulta[] }) => Promise.resolve(p.erro ? { data: null, error: { message: "fora" } } : {
      data: a.p_itens.flatMap((i) => p.anuncios?.includes(i.item_id ?? "") ? [{ chave: i.chave, motivo: "anuncio", catalog_product_id: "cat-1" }]
        : i.codigos.some((c) => p.codigos?.includes(c)) ? [{ chave: i.chave, motivo: "codigo", catalog_product_id: "cat-2" }] : []),
      error: null,
    }),
    from: () => ({ select: () => ({ contains: (_: string, ids: string[]) => ({ limit: () => Promise.resolve({ data: ids.some((i) => p.compras?.includes(i)) ? [{ id: "c" }] : [], error: null }) }) }) }),
  };
}
const venda = (...itens: Array<[string, number, string?]>) => ({ id: 7, total_amount: 999, order_items: itens.map(([id, preco, sku]) => ({ quantity: 2, unit_price: preco, item: { id, title: id, seller_sku: sku ?? null } })) });
const semAnuncio = () => Promise.resolve(new Response("{}", { status: 404 }));
const decidir = (b: ReturnType<typeof banco>, v: unknown, extra: object = {}) =>
  vendaDaVelo(b, { venda: v, mlOrderId: "7", existente: null, token: "t", buscar: semAnuncio, ...extra });

describe("a venda é da Velo?", () => {
  beforeEach(() => esquecerAnunciosLidos());
  it("anúncio da Velo entra inteiro, com o produto", async () => {
    const v = venda(["MLB1", 10]);
    expect(await decidir(banco({ anuncios: ["MLB1"] }), v)).toEqual({ venda: v, catalogProductId: "cat-1" });
  });
  it("SKU da C7 em anúncio de fora entra", async () => {
    expect((await decidir(banco({ codigos: ["C7-9"] }), venda(["X", 10, "C7-9"])))?.catalogProductId).toBe("cat-2");
  });
  it("código de barras só no anúncio (não vem na venda) também entra", async () => {
    const buscar = () => Promise.resolve(new Response(JSON.stringify({ attributes: [{ id: "GTIN", value_name: "111,789" }] }), { status: 200 }));
    expect(await decidir(banco({ codigos: ["789"] }), venda(["X", 10]), { buscar })).not.toBeNull();
  });
  it("produto de outro negócio do vendedor: não entra", async () => {
    expect(await decidir(banco({ anuncios: ["MLB1"] }), venda(["ARNO", 100]))).toBeNull();
  });
  it("vários itens: ficam só os da Velo, com o total deles e a conta dos que saíram", async () => {
    const r = await decidir(banco({ anuncios: ["MLB1"] }), venda(["MLB1", 10.55], ["RACAO", 80]));
    expect(r?.venda.order_items.map((o: { item: { id: string } }) => o.item.id)).toEqual(["MLB1"]);
    expect(r?.venda).toMatchObject({ total_amount: 21.1, velo_itens_de_fora: 1 });
    expect(JSON.stringify(r)).not.toContain("RACAO");
  });
  it.each([500, 429, 401])("ML respondeu %s sobre o anúncio: não decide no escuro", async (status) => {
    await expect(decidir(banco({}), venda(["X", 1]), { buscar: () => Promise.resolve(new Response("", { status })) })).rejects.toBeInstanceOf(VendaSemResposta);
  });
  it("banco fora: não descarta a venda", async () => {
    await expect(decidir(banco({ erro: true }), venda(["MLB1", 1]))).rejects.toBeInstanceOf(VendaSemResposta);
  });
  it("pedido já ligado ou já comprado na C7 continua, mesmo com o anúncio apagado", async () => {
    expect(await decidir(banco({}), venda(["X", 1]), { existente: { catalog_product_id: "cat" } })).not.toBeNull();
    expect(await decidir(banco({ compras: ["7"] }), venda(["X", 1]), { existente: {} })).not.toBeNull();
  });
  it("anúncio ligado à C7 depois passa a entrar", async () => {
    const buscar = () => Promise.resolve(new Response(JSON.stringify({ seller_custom_field: "S1" }), { status: 200 }));
    expect(await decidir(banco({}), venda(["X", 1]), { buscar })).toBeNull();
    expect(await decidir(banco({ codigos: ["S1"] }), venda(["X", 1]), { buscar })).not.toBeNull();
  });
  it("só os códigos da variação vendida contam", () => {
    const item = { variations: [{ id: 1, seller_custom_field: "A" }, { id: 2, attributes: [{ id: "SELLER_SKU", value_name: "B" }] }] };
    expect(codigosDoAnuncio(item, 2)).toEqual(["B"]);
  });
  it("todas as entradas de pedido passam pela regra", () => {
    const ler = (f: string) => readFileSync(`supabase/functions/${f}`, "utf8");
    expect(ler("_shared/mlWebhookQueue.ts")).toMatch(/vendaDaVelo\(/);
    expect(ler("ml-sync-orders/index.ts")).toMatch(/ligacoesDasVendas\(/);
    // O webhook antigo só enfileira: nunca grava pedido direto.
    expect(ler("ml-orders-webhook/index.ts")).toMatch(/enqueue\(/);
    expect(ler("ml-orders-webhook/index.ts")).not.toMatch(/from\("orders"\)\s*\.(insert|upsert)/);
  });
});

describe("limpeza dos pedidos antigos", () => {
  it("nome parecido com produto da C7 fica fora da limpeza", () => {
    const parece = pareceDaVelo(["Mouse Gamer Sem Fio Recarregável RGB"]);
    const l = (id: string, titulo: string | null) => ({ id, ml_order_id: id, titulo, sem_dados_do_item: false, reembolso_ml: false });
    const r = separarParecidas([l("1", "Mouse Gamer Sem Fio RGB"), l("2", "Ventilador Arno 40cm"), l("3", null)], parece);
    expect(r.parecidas.map((x) => x.id)).toEqual(["1"]);
    expect(r.apagaveis.map((x) => x.id)).toEqual(["2", "3"]);
  });
});
