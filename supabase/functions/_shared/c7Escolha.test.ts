import { describe, expect, it, vi } from "vitest";
import type { C7Resposta } from "./c7Api";
import type { ItemDaVenda } from "./c7Compra";
import { carregarEnvios, conferirNoMl } from "./c7Envio";
import { cotacaoEstimada, escolhaDaOpcao, escolhasDe, opcoesDaApi, opcoesDoProduto } from "./c7Escolha";
import type { C7Produto } from "./c7Link";

const respostas = new Map<string, { status: number; corpo: unknown }>();
vi.mock("./mlClient.ts", () => ({
  mlFetch: (url: string) => {
    const r = respostas.get(url.replace("https://api.mercadolibre.com", ""));
    return Promise.resolve(new Response(JSON.stringify(r?.corpo ?? {}), { status: r?.status ?? 404 }));
  },
}));
const fila = vi.hoisted(() => [] as unknown[]);
vi.mock("./mlWebhookQueue.ts", () => ({ enqueue: (_: unknown, corpo: unknown) => { fila.push(corpo); return Promise.resolve({ queued: true }); } }));

const api = (extra: Partial<C7Produto> = {}): C7Produto => ({ id: "P1", nome: "Mouse", status: "ATIVO", preco: 20, estoque: { disponivel: true, quantidade: 5 }, variacoes: [], ...extra });
const ok = (dados: C7Produto): C7Resposta<C7Produto> => ({ ok: true, status: 200, dados }) as C7Resposta<C7Produto>;
const erro = (status: number) => ({ ok: false, status, erro: { codigo: "x", mensagem: "x" } }) as C7Resposta<C7Produto>;

describe("opções da C7 para o produto", () => {
  const p = { c7_product_id: "P1", cost_price: 18, variants: [{ name: "Cor", value: "Preto", cost_price: 19 }, { name: "Cor", value: "Branco", cost_price: 21 }] };
  it("com variações, lista cada uma; sem estoque não pode ser marcada", () => {
    const o = opcoesDaApi(api({ variacoes: [{ nome: "Cor", opcoes: [{ id: "a", nome: "Preto", preco: 22, estoque: 3 }, { id: "b", nome: "Branco", estoque: 0 }] }] }));
    expect(o.map((x) => [x.id, x.preco, x.disponivel])).toEqual([["P1/a", 22, true], ["P1/b", 20, false]]);
    expect(escolhaDaOpcao(o[0])).toMatchObject({ c7_product_id: "P1", c7_variation_id: "a", preco: 22 });
  });
  it("um item só na C7 vira uma opção só", async () => {
    const o = await opcoesDoProduto(p, () => Promise.resolve(ok(api())));
    expect(o).toHaveLength(1);
    expect(escolhaDaOpcao(o[0]).c7_variation_id).toBeNull();
  });
  it("C7 fora do ar: usa o que a Velo conhece, com o custo maior; produto que não existe mais não vira opção", async () => {
    const o = await opcoesDoProduto(p, () => Promise.resolve(erro(503)));
    expect(o).toEqual([{ id: "P1/", nome: "Preto / Branco", preco: 21, imagem: null, disponivel: true }]);
    expect(await opcoesDoProduto(p, () => Promise.resolve(erro(404)))).toEqual([]);
  });
  it("escolha guardada com formato estranho é ignorada", () => {
    expect(escolhasDe(null)).toEqual({});
    expect(escolhasDe({ a: null, b: { c7_product_id: "" }, c: { c7_product_id: "P", nome: 3 } })).toEqual({ c: { c7_product_id: "P", c7_variation_id: null, nome: "", preco: null } });
  });
});

describe("total estimado com a C7 fora do ar", () => {
  const item = (custo: number | null, quantidade = 1): ItemDaVenda => ({ ml_order_id: "1", titulo: "X", quantidade, c7_product_id: "P", c7_variation_id: null, custo });
  it("soma quantidade e FLEX; sem custo de um item, não estima", () => {
    expect(cotacaoEstimada([item(10.1, 3), item(5)], true)).toMatchObject({ subtotal: 35.3, taxa_flex: 15, total: 50.3, estimada: true });
    expect(cotacaoEstimada([item(10), item(null)], false)).toBeNull();
    expect(cotacaoEstimada([], false)).toBeNull();
  });
});

// Banco falso: tabelas em memória, com erro por tabela quando pedido.
type Linha = Record<string, unknown>;
function banco(tabelas: Record<string, Linha[]>, rpc: Linha[] = [], quebrada?: string) {
  return {
    rpc: () => Promise.resolve({ data: rpc, error: null }),
    from: (t: string) => ({
      select: () => {
        let linhas = tabelas[t] ?? [];
        const q: Record<string, unknown> = {
          then: (f: (v: unknown) => unknown) => Promise.resolve(t === quebrada ? { data: null, error: { message: "fora" } } : { data: linhas, error: null }).then(f),
          in: (c: string, v: unknown[]) => { if (["external_id", "ml_order_id", "chave_envio"].includes(c)) linhas = linhas.filter((l) => v.includes(l[c])); return q; },
          maybeSingle: () => Promise.resolve({ data: linhas[0] ?? null, error: null }),
        };
        for (const m of ["eq", "or", "order", "limit", "not", "contains"]) q[m] = () => q;
        return q;
      },
    }),
  };
}
const venda = (id: string, anuncio: string, extra: Linha = {}, raw: Linha = {}): Linha => ({
  id, user_id: "u", ml_order_id: id, shipment_id: "E1", status: "paid", buyer_name: "C", product_title: anuncio, quantity: 1, catalog_product_id: null,
  raw: { status: "paid", pack_id: "PK", shipping: { id: "E1", status: "ready_to_ship" }, order_items: [{ quantity: 2, item: { id: anuncio, title: anuncio } }], ...raw }, ...extra,
});
const cat = (id: string, extra: Linha = {}) => ({ id: `id-${id}`, external_id: id, c7_link_status: "ligado", c7_product_id: `API-${id}`, variants: [], c7_preco_revisao: null, c7_variacoes_ok: null, cost_price: 10, ...extra });
const pub = (anuncio: string, produto: string) => ({ ml_item_id: anuncio, catalog_product_id: produto, variation_value: null, user_id: "u" });

describe("montagem do envio", () => {
  it("pacote com dois pedidos: uma compra só, cada item no seu produto da C7", async () => {
    const m = await carregarEnvios(banco({ orders: [venda("1", "A"), venda("2", "B")], user_publications: [pub("A", "mouse"), pub("B", "cabo")], catalog_products: [cat("mouse"), cat("cabo")] }), "u", ["1"]);
    const e = m.get("1")!;
    expect(e.mlOrderIds).toEqual(["1", "2"]);
    expect(e.motivo).toBeNull();
    expect(e.itensC7).toEqual([{ produto_id: "API-mouse", quantidade: 2 }, { produto_id: "API-cabo", quantidade: 2 }]);
    expect(m.get("2")!.idempotencyKey).toBe(e.idempotencyKey);
  });
  it("anúncio que não saiu da Velo: pelo código compra direto; pelo título pede confirmação", async () => {
    const t = { orders: [venda("1", "FORA")], catalog_products: [cat("mouse")] };
    const porCodigo = (await carregarEnvios(banco(t, [{ chave: "1:0", motivo: "codigo", catalog_product_id: "mouse" }]), "u", ["1"])).get("1")!;
    expect(porCodigo.itensC7).toEqual([{ produto_id: "API-mouse", quantidade: 2 }]);
    const porTitulo = (await carregarEnvios(banco(t, [{ chave: "1:0", motivo: "titulo", catalog_product_id: "mouse" }]), "u", ["1"])).get("1")!;
    expect(porTitulo.motivo).toBe("escolher_variacao");
  });
  it("escolha gravada na compra continua valendo na fila", async () => {
    const mouse = cat("mouse", { variants: [{ name: "Cor", value: "Preto" }, { name: "Cor", value: "Branco" }] });
    const t = { orders: [venda("1", "A")], user_publications: [pub("A", "mouse")], catalog_products: [mouse] };
    const antes = (await carregarEnvios(banco(t), "u", ["1"])).get("1")!;
    expect(antes.motivo).toBe("escolher_variacao");
    const compras = [{ chave_envio: antes.chave, escolhas: { [antes.itens[0].chave!]: { c7_product_id: "API-mouse", c7_variation_id: "b" } } }];
    const depois = (await carregarEnvios(banco({ ...t, c7_compras: compras }), "u", ["1"])).get("1")!;
    expect(depois.itensC7).toEqual([{ produto_id: "API-mouse", variacao_id: "b", quantidade: 2 }]);
  });
  it("venda encerrada não pede escolha", async () => {
    const mouse = cat("mouse", { variants: [{ name: "Cor", value: "Preto" }, { name: "Cor", value: "Branco" }] });
    const e = (await carregarEnvios(banco({ orders: [venda("1", "A", {}, { status: "cancelled" })], user_publications: [pub("A", "mouse")], catalog_products: [mouse] }), "u", ["1"])).get("1")!;
    expect(e.motivo).toBe("venda_encerrada");
  });
  it.each(["user_publications", "catalog_products", "c7_compras", "dropship_orders"])("leitura de %s falhou: para, em vez de dizer que não tem ligação", async (tabela) => {
    const t = { orders: [venda("1", "A")], user_publications: [pub("A", "mouse")], catalog_products: [cat("mouse")] };
    await expect(carregarEnvios(banco(t, [], tabela), "u", ["1"])).rejects.toThrow("fora");
  });
});

describe("pacote conferido no Mercado Livre", () => {
  const t = {
    orders: [venda("1", "A")], user_publications: [pub("A", "mouse")], catalog_products: [cat("mouse")],
    user_integrations: [{ access_token: "tok", expires_at: new Date(Date.now() + 3_600_000).toISOString(), ml_user_id: "9" }],
  };
  const conferir = async (rpc: Linha[]) => {
    const supa = banco(t, rpc);
    return await conferirNoMl(supa, (await carregarEnvios(supa, "u", ["1"])).get("1")!);
  };
  const preparar = (outra?: { status: number; corpo: unknown }) => {
    respostas.clear();
    fila.length = 0;
    respostas.set("/orders/1", { status: 200, corpo: { id: 1, status: "paid", shipping: { id: "E1" } } });
    respostas.set("/shipments/E1", { status: 200, corpo: { id: "E1", status: "ready_to_ship" } });
    respostas.set("/packs/PK", { status: 200, corpo: { orders: outra ? [{ id: 1 }, { id: 2 }] : [{ id: 1 }] } });
    if (outra) respostas.set("/orders/2", outra);
  };
  const segunda = { id: 2, status: "paid", seller: { id: 9 }, shipping: { id: "E1" }, order_items: [{ quantity: 1, item: { id: "Z", title: "Z" } }] };

  it("pacote completo: segue", async () => {
    preparar();
    expect(await conferir([])).toMatchObject({ conferido: true, ativa: true, fora: 0, faltam: [] });
  });
  it("falta uma venda da Velo: não compra pela metade e põe a que falta na fila", async () => {
    preparar({ status: 200, corpo: segunda });
    expect(await conferir([{ chave: "0:0", motivo: "anuncio", catalog_product_id: "cabo" }])).toMatchObject({ faltam: ["2"] });
    expect(fila).toEqual([{ topic: "orders_v2", resource: "/orders/2", user_id: 9 }]);
  });
  it("a outra venda é de fora da Velo: só conta, nada é guardado", async () => {
    preparar({ status: 200, corpo: segunda });
    expect(await conferir([])).toMatchObject({ faltam: [], fora: 1 });
    expect(fila).toEqual([]);
  });
  it("Mercado Livre sem resposta sobre a outra venda: não paga", async () => {
    preparar({ status: 500, corpo: {} });
    expect(await conferir([])).toMatchObject({ conferido: false });
  });
});
