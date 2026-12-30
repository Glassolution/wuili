import { describe, expect, it } from "vitest";
import type { C7Produto } from "./c7Link";
import { variacoesNoMesmoItem, variacoesParaConferir } from "./c7EmConferencia";
import { ligacaoDoItem } from "./c7Compra";
import { calcularAtualizacaoPorVariacao } from "./c7Sync";
import { assinaturaDasSugestoes, indexarParaSugestao, planoDasSugestoes, sugerirVariacoes, type VeloParaSugerir } from "./c7Sugestao";
import { aplicarEscolhas } from "./c7Variacao";

const api = (id: string, nome: string, preco = 17, extra: Partial<C7Produto> = {}): C7Produto =>
  ({ id, nome, preco, status: "ATIVO", estoque: { disponivel: true, quantidade: 50 }, ...extra });
const velo = (title: string, name: string, valores: string[], extra: Partial<VeloParaSugerir> = {}, v: Record<string, unknown> = {}): VeloParaSugerir => ({
  external_id: "velo-1", title, gtin: null, images: [], cost_price: 17, c7_product_id: "atual",
  variants: valores.map((value) => ({ name, value, cost_price: 17, stock: 100, ...v })), ...extra,
});
const sugerir = (v: VeloParaSugerir, lista: C7Produto[], donos: Record<string, string> = { atual: "velo-1" }) =>
  sugerirVariacoes(v, indexarParaSugestao(lista), (id) => donos[id])!;
const resumo = (v: VeloParaSugerir, lista: C7Produto[], donos?: Record<string, string>) =>
  sugerir(v, lista, donos).map((s) => [s.valor, s.tipo, s.c7_product_id, s.certeza]);

const CORES = ["Azul", "Preto", "Rosa"];
const CAIXA = "Alto-falante Altomex caixa de som Mini Speaker WS-887";

describe("sugestões por variação", () => {
  it("acha o item separado de cada cor", () => {
    const lista = [api("atual", `${CAIXA} preto`), api("a", `${CAIXA} azul`), api("r", `${CAIXA} rosa`)];
    expect(resumo(velo(CAIXA, "Cor", CORES), lista)).toEqual([
      ["Azul", "trocar", "a", "media"], ["Preto", "manter", "atual", "alta"], ["Rosa", "trocar", "r", "media"],
    ]);
  });

  it("GTIN igual, além do nome, dá certeza alta", () => {
    const gtin = "7897524205461";
    const s = resumo(velo(CAIXA, "Cor", CORES, { gtin }), [api("atual", `${CAIXA} preto`, 17, { gtin }), api("a", `${CAIXA} azul`, 17, { gtin })]);
    expect(s[0]).toEqual(["Azul", "trocar", "a", "alta"]);
  });

  it("nome que lista as cores é cor sortida", () => {
    expect(resumo(velo("Bolas de natal", "Cor", ["Dourado", "Prata"]), [api("atual", "Bolas de natal cor dourado ou vermelho ou prata")]))
      .toEqual([["Dourado", "sortida", "atual", "media"], ["Prata", "sortida", "atual", "media"]]);
  });

  it("item próprio que sumiu da C7 não vira sem par sozinho", () => {
    const v = velo(CAIXA, "Cor", CORES);
    ["sumiu", "atual", "atual"].forEach((id, i) => { v.variants[i].c7_product_id = id; });
    expect(resumo(v, [api("atual", `${CAIXA} preto`)]).map((x) => x[1])).toEqual(["escolher", "manter", "sem_par"]);
  });

  it("WS-887: um item 'preto' com um SKU só para as cores vira cor sortida com certeza baixa", () => {
    const s = sugerir(velo(CAIXA, "Cor", CORES, {}, { sku: "MIN-WS-887" }), [api("atual", `${CAIXA} preto`)]);
    expect(s.map((x) => [x.tipo, x.certeza])).toEqual([["sortida", "baixa"], ["sortida", "baixa"], ["sortida", "baixa"]]);
    expect(s[0].motivo).toContain("Confirme com a C7");
  });

  it("item 'preto' sem SKU em comum: só o Preto fica, as outras ficam sem par", () => {
    expect(resumo(velo(CAIXA, "Cor", CORES), [api("atual", `${CAIXA} preto`)])).toEqual([
      ["Azul", "sem_par", null, "media"], ["Preto", "manter", "atual", "alta"], ["Rosa", "sem_par", null, "media"],
    ]);
  });

  it("item único sem cor no nome: cor sortida; com 'sortidas' no nome, certeza alta", () => {
    expect(resumo(velo(CAIXA, "Cor", CORES), [api("atual", CAIXA)]).every((x) => x[1] === "sortida" && x[3] === "baixa")).toBe(true);
    expect(resumo(velo(CAIXA, "Cor", CORES), [api("atual", `${CAIXA} cores sortidas`)]).every((x) => x[1] === "sortida" && x[3] === "alta")).toBe(true);
  });

  it("não troca por outro modelo com nome parecido nem por cor misturada", () => {
    const lista = [api("atual", `${CAIXA} preto`), api("x", CAIXA.replace("887", "889") + " azul"), api("y", `${CAIXA} rosa com azul`)];
    expect(resumo(velo(CAIXA, "Cor", CORES), lista).filter((x) => x[1] === "trocar")).toEqual([]);
  });

  it("não troca por item muito mais caro", () => {
    expect(resumo(velo(CAIXA, "Cor", CORES), [api("atual", `${CAIXA} preto`), api("a", `${CAIXA} azul`, 60)])[0][1]).toBe("sem_par");
  });

  it("item da C7 já usado por outro produto da Velo não é sugerido, mas é avisado", () => {
    const s = sugerir(velo(CAIXA, "Cor", CORES), [api("atual", `${CAIXA} preto`), api("a", `${CAIXA} azul`)], { atual: "velo-1", a: "velo-2" });
    expect(s[0]).toMatchObject({ tipo: "sem_par", certeza: "baixa" });
    expect(s[0].motivo).toContain("já ligado a outro produto da Velo");
  });

  it("opções dentro do item: liga pela opção e a que não existe fica sem par", () => {
    const p = api("atual", "Capa celular", 17, { variacoes: [{ nome: "Cor", opcoes: [{ id: "o1", nome: "Azul" }, { id: "o2", nome: "Preto" }] }] });
    const s = sugerir(velo("Capa celular", "Cor", CORES), [p]);
    expect(s.map((x) => [x.tipo, x.c7_variation_id])).toEqual([["manter", "o1"], ["manter", "o2"], ["sem_par", null]]);
    expect(s[2].certeza).toBe("alta");
  });

  it("tamanho nunca é sortido: sem prova, o admin escolhe e nada pode ser aplicado", () => {
    const v = velo("Cabo de rede cat6 2 3 metros", "Tamanho", ["2 metros", "3 metros"]);
    const s = sugerir(v, [api("atual", "Cabo De Rede Cat6 2 3 Metros")]);
    expect(s.map((x) => x.tipo)).toEqual(["escolher", "escolher"]);
    expect(planoDasSugestoes(s, v)).toEqual({ ok: false, motivo: "escolher" });
  });

  it("tamanho com preços bem diferentes: o preço aponta um, com certeza baixa", () => {
    const v = velo("Caneta que apaga", "Tipo", ["Unidade", "Caixa"]);
    v.variants[0].cost_price = 11;
    v.variants[1].cost_price = 68;
    expect(resumo(v, [api("atual", "Caneta que apaga azul", 10.5)])).toEqual([
      ["Unidade", "manter", "atual", "baixa"], ["Caixa", "sem_par", null, "baixa"],
    ]);
  });

  it("o item ligado sumiu da C7: não sugere nada", () => {
    expect(resumo(velo(CAIXA, "Cor", CORES), []).every((x) => x[1] === "escolher")).toBe(true);
  });

  it("variação que já tem item só dela não é mexida", () => {
    const v = velo(CAIXA, "Cor", CORES);
    v.variants[0].c7_product_id = "meu";
    v.variants[1].c7_product_id = "atual";
    v.variants[2].c7_product_id = "atual";
    const s = resumo(v, [api("meu", "Nome qualquer"), api("atual", `${CAIXA} preto`)], { atual: "velo-1", meu: "velo-1" });
    expect(s[0]).toEqual(["Azul", "manter", "meu", "alta"]);
    expect(s[2][1]).toBe("sem_par");
  });

  it("a assinatura muda quando a ligação ou a sugestão muda", () => {
    const v = velo(CAIXA, "Cor", CORES);
    const a = assinaturaDasSugestoes(sugerir(v, [api("atual", `${CAIXA} preto`)]), v.variants);
    expect(assinaturaDasSugestoes(sugerir(v, [api("atual", CAIXA)]), v.variants)).not.toBe(a);
    v.variants[0].c7_product_id = "outro";
    expect(assinaturaDasSugestoes(sugerir({ ...v, c7_product_id: "atual" }, [api("atual", `${CAIXA} preto`)]), v.variants)).not.toBe(a);
  });
});

describe("depois de aplicar", () => {
  const produto = (v: VeloParaSugerir, variants: unknown, ok: string | null = null) => ({
    c7_link_status: "ligado", c7_product_id: v.c7_product_id, variants, c7_preco_revisao: null, c7_variacoes_ok: ok,
  });

  it("enquanto não é resolvido, nenhuma cor é comprada pela API", () => {
    const v = velo(CAIXA, "Cor", CORES);
    for (const cor of CORES) expect(ligacaoDoItem(produto(v, v.variants), cor)).toBeNull();
  });

  it("sem par: estoque zero só nela, as outras seguem e a compra volta certa", () => {
    const lista = [api("atual", `${CAIXA} preto`), api("a", `${CAIXA} azul`)];
    const v = velo(CAIXA, "Cor", CORES);
    const plano = planoDasSugestoes(sugerir(v, lista), v);
    if (!plano.ok) throw new Error("era para aplicar");
    expect(plano.so_confirma).toBe(false);
    const variants = aplicarEscolhas(v.variants, plano.escolhas);
    const a = calcularAtualizacaoPorVariacao(
      { external_id: "velo-1", cost_price: 17, stock_quantity: 85, is_active: true, variants },
      new Map(lista.map((p) => [p.id, p])), { travaPrecos: false, agora: "2026-12-29T00:00:00Z", usarPrecoApi: true },
    );
    const novas = a.patch.variants as Array<{ stock: number }>;
    expect(novas.map((x) => x.stock)).toEqual([50, 50, 0]);
    expect(a.patch.is_active).toBeUndefined();
    const p = produto(v, novas);
    expect(variacoesParaConferir(p)).toBeNull();
    expect(ligacaoDoItem(p, "Azul")?.c7_product_id).toBe("a");
    expect(ligacaoDoItem(p, "Preto")?.c7_product_id).toBe("atual");
    expect(ligacaoDoItem(p, "Rosa")).toBeNull();
  });

  it("cor sortida só confirma: não muda a ligação e a compra volta para o mesmo item", () => {
    const v = velo(CAIXA, "Cor", CORES);
    expect(planoDasSugestoes(sugerir(v, [api("atual", CAIXA)]), v)).toMatchObject({ ok: true, so_confirma: true });
    const p = produto(v, v.variants, variacoesNoMesmoItem(produto(v, v.variants)));
    expect(ligacaoDoItem(p, "Rosa")?.c7_product_id).toBe("atual");
  });

  it("duas variações no mesmo item dividem o estoque, sem somar duas vezes", () => {
    const v = velo(CAIXA, "Cor", CORES);
    ["atual", "atual", "a"].forEach((id, i) => { v.variants[i].c7_product_id = id; });
    const a = calcularAtualizacaoPorVariacao(
      { external_id: "velo-1", cost_price: 17, stock_quantity: 1, is_active: true, variants: v.variants },
      new Map([["atual", api("atual", "x")], ["a", api("a", "y")]]), { travaPrecos: false, agora: "2026-12-29T00:00:00Z" },
    );
    expect(a.patch.stock_quantity).toBe(100);
  });

  it("opções todas zeradas com o item em estoque: segue o estoque do item", () => {
    const p = api("a", "x", 17, { variacoes: [{ nome: "Cor", opcoes: [{ id: "o1", nome: "Azul", estoque: 0 }, { id: "o2", nome: "Preto", estoque: 0 }] }] });
    const variants = [{ name: "Cor", value: "Azul", c7_product_id: "a", c7_variation_id: "o1", stock: 0 }, { name: "Cor", value: "Rosa", stock: 5 }];
    const r = calcularAtualizacaoPorVariacao(
      { external_id: "velo-1", cost_price: 17, stock_quantity: 1, is_active: true, variants },
      new Map([["a", p]]), { travaPrecos: false, agora: "2026-12-29T00:00:00Z" },
    );
    expect((r.patch.variants as Array<{ stock: number }>).map((x) => x.stock)).toEqual([50, 0]);
  });
});
