import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fichaPelaApi, produtoPelaApi } from "@/components/dashboard/compraC7/compraC7";
import { itensParaC7, ligacaoDoItem } from "./c7Compra";
import { compararLigacao, leituraDaComparacao } from "./c7Conferencia";
import { carregarEnvios, corpoDoPedido } from "./c7Envio";
import { variacoesNoMesmoItem } from "./c7EmConferencia";
import type { EscolhaC7 } from "./c7Escolha";
import { ligacaoSuspeita } from "./c7Suspeita";
import { calcularAtualizacao, calcularAtualizacaoPorVariacao, podeLigarSozinho } from "./c7Sync";

const revisao = (pct: number, extra: object = {}) => ({ custo_atual: 100, custo_api: 100 + pct, diferenca_pct: pct, detectado_em: "2026-12-29T00:00:00Z", ...extra });

describe("ligação suspeita", () => {
  it.each([[60, false], [60.01, true], [310, true], [-80, false], [35, false]])("diferença de %s%% → %s", (p, e) => expect(ligacaoSuspeita(revisao(p))).toBe(e));
  it("sem revisão, aprovada pelo admin, em texto ou sem o percentual", () => {
    expect(ligacaoSuspeita(null)).toBe(false);
    expect(ligacaoSuspeita(revisao(310, { aprovar: true }))).toBe(false);
    expect(ligacaoSuspeita(JSON.stringify(revisao(100)))).toBe(true);
    expect(ligacaoSuspeita({ custo_atual: 30, custo_api: 123 })).toBe(true);
    expect(ligacaoSuspeita({})).toBe(false);
  });
});

// Banco falso com só o que carregarEnvios lê. Devolve SÓ as colunas pedidas no select:
// se alguém tirar c7_preco_revisao da consulta, estes testes quebram.
function banco(produtos: Array<Record<string, unknown>>, itens: Array<{ venda: string; anuncio: string; variacao?: string }>) {
  const tabelas: Record<string, Array<Record<string, unknown>>> = {
    user_integrations: [],
    orders: itens.map((i) => ({
      id: i.venda, user_id: "u", ml_order_id: i.venda, shipment_id: "E1", status: "paid", buyer_name: "C", product_title: i.anuncio, quantity: 1,
      raw: { status: "paid", shipping: { status: "ready_to_ship" }, order_items: [{ quantity: 1, item: { id: i.anuncio, title: i.anuncio, variation_attributes: i.variacao ? [{ value_name: i.variacao }] : [] } }] },
    })),
    user_publications: itens.map((i) => ({ ml_item_id: i.anuncio, catalog_product_id: i.anuncio.replace("MLB-", ""), variation_value: i.variacao ?? null, user_id: "u" })),
    catalog_products: produtos,
    dropship_orders: itens.map((i) => ({ id: `d${i.venda}`, ml_order_id: i.venda, etiqueta_ml_url: "https://etq" })),
    c7_compras: [],
  };
  return {
    rpc: () => Promise.resolve({ data: [], error: null }),
    from: (t: string) => ({
      select: (colunas: string) => {
        const linhas = tabelas[t].map((l) => Object.fromEntries(colunas.split(",").map((c) => [c.trim(), l[c.trim()]])));
        const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok) };
        for (const m of ["eq", "in", "or", "order", "limit", "not"]) q[m] = () => q;
        return q;
      },
    }),
  };
}
const produto = (external_id: string, extra: object = {}) => ({ id: `id-${external_id}`, external_id, c7_link_status: "ligado", c7_product_id: `API-${external_id}`, variants: [], c7_preco_revisao: null, c7_variacoes_ok: null, ...extra });

describe("produto com ligação suspeita nunca é comprado pela API", () => {
  const sd = produto("sandisk", {
    c7_preco_revisao: revisao(310),
    variants: [{ name: "Tamanho", value: "64GB", c7_product_id: "A64" }, { name: "Tamanho", value: "128GB", c7_product_id: "A128" }],
  });
  it("nem o produto inteiro nem uma variação certa dele", () => {
    expect(ligacaoDoItem(sd, "64GB")).toBeNull();
    expect(ligacaoDoItem(produto("x", { c7_preco_revisao: revisao(61) }), null)).toBeNull();
    expect(ligacaoDoItem({ ...sd, c7_preco_revisao: revisao(59) }, "64GB")).toEqual({ c7_product_id: "A64", c7_variation_id: null });
  });
  it("o envio fica com o motivo e sem nenhum item para a C7", async () => {
    const e = (await carregarEnvios(banco([sd], [{ venda: "1", anuncio: "MLB-sandisk", variacao: "64GB" }]), "u", ["1"])).get("1")!;
    expect(e.motivo).toBe("ligacao_em_conferencia");
    expect(e.titulosSemLigacao).toEqual(["MLB-sandisk"]);
    expect(corpoDoPedido(e).itens).toEqual([]);
  });
  it("carrinho com um item suspeito: o envio inteiro não vai", async () => {
    const e = (await carregarEnvios(banco([sd, produto("mouse")], [{ venda: "1", anuncio: "MLB-mouse" }, { venda: "2", anuncio: "MLB-sandisk", variacao: "64GB" }]), "u", ["1"])).get("1")!;
    expect(e.motivo).toBe("ligacao_em_conferencia");
    expect(e.itensC7).toEqual([]);
  });
  it("aprovado pelo admin (revisão limpa) ou aumento até 60%: volta a comprar", async () => {
    for (const r of [null, revisao(45)]) {
      const e = (await carregarEnvios(banco([{ ...sd, c7_preco_revisao: r }], [{ venda: "1", anuncio: "MLB-sandisk", variacao: "64GB" }]), "u", ["1"])).get("1")!;
      expect(e.motivo).toBeNull();
      expect(e.itensC7).toEqual([{ produto_id: "A64", quantidade: 1 }]);
    }
  });
  it("mesmo com ids no item, a marca de conferência barra", () => {
    expect(itensParaC7([{ ml_order_id: "1", titulo: "SD", quantidade: 1, c7_product_id: "A64", c7_variation_id: null, em_conferencia: true }]))
      .toEqual({ ok: false, motivo: "ligacao_em_conferencia", titulos: ["SD"] });
  });
  describe("variações da Velo no mesmo item da C7", () => {
    const v = (value: string, extra: object = {}) => ({ name: "Cor", value, ...extra });
    const mouse = produto("mouse", { variants: [v("Preto"), v("Branco")] });
    const comprar = async (p: Record<string, unknown>, variacao?: string, escolhas: Record<string, EscolhaC7> = {}) =>
      (await carregarEnvios(banco([p], [{ venda: "1", anuncio: "MLB-mouse", variacao }]), "u", ["1"], escolhas)).get("1")!;
    it("sem escolha do vendedor não compra nenhuma delas", async () => {
      for (const cor of ["Preto", "Branco", undefined]) {
        const e = await comprar(mouse, cor);
        expect(e.motivo).toBe("escolher_variacao");
        expect(corpoDoPedido(e).itens).toEqual([]);
      }
    });
    it("a escolha do vendedor libera só aquela compra, e só para item do próprio produto", async () => {
      const chave = "1:MLB-mouse:", escolha = (id: string): Record<string, EscolhaC7> => ({ [chave]: { c7_product_id: id, c7_variation_id: "V2", nome: "Branco", preco: 20 } });
      const e = await comprar(mouse, "Branco", escolha("API-mouse"));
      expect(e.motivo).toBeNull();
      expect(e.itensC7).toEqual([{ produto_id: "API-mouse", variacao_id: "V2", quantidade: 1 }]);
      expect(Object.keys(e.escolhas)).toEqual([chave]);
      expect((await comprar(mouse, "Branco", escolha("DE-OUTRO"))).motivo).toBe("escolher_variacao");
      expect((await comprar({ ...mouse, c7_preco_revisao: revisao(80) }, "Branco", escolha("API-mouse"))).motivo).toBe("ligacao_em_conferencia");
    });
    it("confirmado: volta a comprar; mudou a ligação ou entrou variação: barra de novo", async () => {
      const ok = variacoesNoMesmoItem(mouse);
      expect((await comprar({ ...mouse, c7_variacoes_ok: ok }, "Preto")).itensC7).toEqual([{ produto_id: "API-mouse", quantidade: 1 }]);
      expect((await comprar({ ...mouse, c7_variacoes_ok: ok, c7_product_id: "OUTRO" }, "Preto")).motivo).toBe("escolher_variacao");
      expect((await comprar({ ...mouse, c7_variacoes_ok: ok, variants: [v("Preto"), v("Branco"), v("Rosa")] }, "Preto")).motivo).toBe("escolher_variacao");
    });
    it("confirmar as variações não libera preço suspeito", async () => {
      expect((await comprar({ ...mouse, c7_variacoes_ok: variacoesNoMesmoItem(mouse), c7_preco_revisao: revisao(80) }, "Preto")).motivo).toBe("ligacao_em_conferencia");
    });
    it("só pega repetição de verdade", () => {
      const r = (variants: unknown, c7_product_id = "P") => variacoesNoMesmoItem({ c7_product_id, variants });
      expect(r([])).toBeNull();
      expect(r([v("Preto")])).toBeNull();
      expect(r([v("Preto"), v("Preto")])).toBeNull();
      expect(r([v("Preto", { c7_variation_id: "1" }), v("Branco", { c7_variation_id: "2" })])).toBeNull();
      expect(r([v("Preto", { c7_product_id: "A" }), v("Branco", { c7_product_id: "B" }), v("Rosa"), v("Azul")])).toBeNull();
      expect(r([v("Preto", { c7_product_id: "A" }), v("Branco", { c7_product_id: "A" }), v("Rosa", { c7_product_id: "B" })])).not.toBeNull();
      expect(r(JSON.stringify([v("Preto"), v("Branco")]))).toBe(r([v("Branco"), v("Preto")]));
    });
    it("a ficha do produto não manda para o fornecedor: a variação é escolhida ao pagar", () => {
      expect(fichaPelaApi(true, mouse)).toBe(true);
      expect(fichaPelaApi(true, { ...mouse, c7_preco_revisao: revisao(80) })).toBe(false);
      expect(fichaPelaApi(true, null)).toBe(false);
    });
  });
  it("a tela volta a mostrar o link do fornecedor", () => {
    expect(produtoPelaApi(true, "ligado", null)).toBe(true);
    expect(produtoPelaApi(true, "ligado", revisao(100))).toBe(false);
    expect(produtoPelaApi(false, "ligado", null)).toBe(false);
  });
  it("todos os caminhos passam pela trava: cotar, pagar, automático e a fila antes do POST /pedidos", () => {
    const ler = (f: string) => readFileSync(`supabase/functions/${f}/index.ts`, "utf8").replace(/\r\n/g, "\n");
    const compra = ler("c7-compra"), cron = ler("c7-compras-cron");
    const parte = (s: string, de: string) => s.slice(s.indexOf(de), s.indexOf("\n}\n", s.indexOf(de)));
    for (const fn of ["async function cotar(", "async function pagar("]) {
      const c = parte(compra, fn);
      expect(c.indexOf("if (envio.motivo)")).toBeGreaterThan(0);
      expect(c.indexOf("if (envio.motivo)")).toBeLessThan(c.indexOf("cotarEnvio("));
    }
    expect(parte(cron, "async function automaticos(")).toContain("e.motivo === null");
    const p = parte(cron, "async function processar(");
    expect(p.indexOf('envio?.motivo === "ligacao_em_conferencia"')).toBeGreaterThan(0);
    for (const trava of ['envio?.motivo === "ligacao_em_conferencia"', 'envio?.motivo === "escolher_variacao"', "cresceu", "ml.faltam?.length", "c.cotacao?.estimada === true"]) {
      expect(p.indexOf(trava)).toBeGreaterThan(0);
      expect(p.indexOf(trava)).toBeLessThan(p.indexOf("criarPedidoC7("));
    }
    expect(cron.split("criarPedidoC7(").length - 1).toBe(1);
  });
});

describe("sincronização", () => {
  const agora = "2026-12-29T12:00:00Z";
  const api = (preco: number) => ({ id: "P", nome: "X", status: "ATIVO", preco, estoque: { disponivel: true, quantidade: 7 }, variacoes: [] });
  const linha = (extra: object = {}) => ({ external_id: "x", cost_price: 100, stock_quantity: 3, is_active: true, variants: [], c7_preco_revisao: null, ...extra });
  it("suspeito continua ligado: o estoque atualiza e o custo não", () => {
    const a = calcularAtualizacao(linha(), api(200), { travaPrecos: false, agora });
    expect(a.patch.stock_quantity).toBe(7);
    expect(a.patch).not.toHaveProperty("cost_price");
    expect(ligacaoSuspeita(a.patch.c7_preco_revisao)).toBe(true);
  });
  it("desligar o preço VIP não apaga a suspeita (a compra seguiria a ligação errada)", () => {
    expect(calcularAtualizacao(linha({ c7_preco_revisao: revisao(100) }), api(200), { travaPrecos: false, agora, usarPrecoApi: false }).patch).not.toHaveProperty("c7_preco_revisao");
    expect(calcularAtualizacao(linha({ c7_preco_revisao: revisao(40) }), api(140), { travaPrecos: false, agora, usarPrecoApi: false }).patch.c7_preco_revisao).toBeNull();
  });
  it("aprovar aplica o preço e, na sync seguinte, não volta para a conferência", () => {
    const a = calcularAtualizacao(linha({ c7_preco_revisao: revisao(100, { aprovar: true }) }), api(200), { travaPrecos: false, agora });
    expect(a.patch).toMatchObject({ cost_price: 200, c7_preco_revisao: null });
    expect(calcularAtualizacao(linha({ cost_price: 200 }), api(200), { travaPrecos: false, agora }).revisao).toBeNull();
  });
  it("por variação, aprovar põe em cada uma o preço do seu par", () => {
    const l = linha({ cost_price: 30, c7_preco_revisao: revisao(310, { aprovar: true }), variants: [{ name: "Tamanho", value: "64GB", cost_price: 99, c7_product_id: "A" }, { name: "Tamanho", value: "128GB", cost_price: 129, c7_product_id: "B" }] });
    const a = calcularAtualizacaoPorVariacao(l, new Map([["A", { ...api(87), id: "A" }], ["B", { ...api(123), id: "B" }]]), { travaPrecos: false, agora });
    expect(a.patch.cost_price).toBe(87);
    expect((a.patch.variants as Array<{ cost_price: number }>).map((v) => v.cost_price)).toEqual([87, 123]);
  });
  it("desligado pelo admin não é religado sozinho", () => {
    expect(podeLigarSozinho({ c7_link_status: "revisao", c7_desligado_em: agora })).toBe(false);
    expect(podeLigarSozinho({ c7_link_status: "revisao", c7_desligado_em: null })).toBe(true);
    expect(podeLigarSozinho({ c7_link_status: null })).toBe(true);
    expect(podeLigarSozinho({ c7_link_status: "ligado" })).toBe(false);
    const sync = readFileSync("supabase/functions/c7-sync-catalogo/index.ts", "utf8");
    // Toda gravação de ligação automática também confere no banco.
    expect(sync.match(/\.or\(FILTRO_NAO_LIGADO\)/g)?.length).toBe(sync.match(/\.is\("c7_desligado_em", null\)\.or\(FILTRO_NAO_LIGADO\)/g)?.length);
  });
});

describe("Ligações para conferir", () => {
  const apis = new Map([["A", 87, 50], ["B", 123, 48]].map(([id, preco, q]) => [String(id), { id: String(id), nome: String(id), status: "ATIVO", preco: Number(preco), estoque: { disponivel: true, quantidade: Number(q) }, variacoes: [] }]));
  it("compara cada variação com o seu par e reconhece o alarme de mínimo × máximo", () => {
    const c = compararLigacao({ cost_price: 30, c7_product_id: "A", variants: [{ name: "T", value: "16GB", cost_price: 30 }, { name: "T", value: "64GB", cost_price: 99, c7_product_id: "A" }, { name: "T", value: "128GB", cost_price: 129, c7_product_id: "B" }] }, apis);
    expect(c.map((x) => [x.variacao, x.preco_c7, x.estoque_c7])).toEqual([["16GB", null, null], ["64GB", 87, 50], ["128GB", 123, 48]]);
    expect(leituraDaComparacao(c)).toBe("variacoes_batem");
  });
  it("duas variações no mesmo produto da C7 e preço longe", () => {
    expect(leituraDaComparacao(compararLigacao({ cost_price: 11, c7_product_id: "A", variants: [{ name: "Tipo", value: "Unidade", cost_price: 11 }, { name: "Tipo", value: "Caixa com 12", cost_price: 68 }] }, apis))).toBe("um_para_varias");
    expect(leituraDaComparacao(compararLigacao({ cost_price: 40, c7_product_id: "A", variants: [] }, apis))).toBe("preco_longe");
  });
});
