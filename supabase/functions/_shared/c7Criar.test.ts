import { describe, expect, it } from "vitest";
import { descricaoDaApi, externalIdDaApi, linhaDoProdutoApi, motivoParaNaoCriar, precoDaApi, temVariacoesReais } from "./c7Criar.ts";
import type { C7Produto } from "./c7Link.ts";

const fotos = ["https://s3.c7integra.com.br/a.jpg", "https://s3.c7integra.com.br/b.jpg", "https://s3.c7integra.com.br/c.jpg"];
const base = (extra: Record<string, unknown> = {}): C7Produto => ({
  id: "p1", sku: "FONE-P47", nome: "Fone de Ouvido Bluetooth P47", preco: 40, preco_promocional: null,
  gtin: "7891234567895", ncm: "8518.30.00", estoque: { disponivel: true, quantidade: 12 }, status: "ATIVO", variacoes: [],
  imagens: fotos, categorias: [{ id: "c", nome: "Eletrônicos", slug: "eletronicos" }], marcas: ["Inova"], dimensoes: { peso_kg: 0.3 },
  descricao: "Fone sem fio.", ...extra,
} as unknown as C7Produto);

describe("c7Criar", () => {
  it("monta a linha já ligada com c7-<id>", () => {
    const l = linhaDoProdutoApi(base(), "2026-12-19T00:00:00Z");
    expect(l.external_id).toBe("c7-p1");
    expect(l.c7_link_method).toBe("api");
    expect(l.c7_product_ids).toEqual(["p1"]);
    expect(l.cost_price).toBe(40);
    expect(l.suggested_price).toBe(80);
    expect(l.ncm).toBe("85183000");
    expect(l.category).toBe("Áudio");
    expect(l.c7_category).toBe("Eletrônicos");
    expect(l.category_regra).toBe(1);
    expect(l.brand).toBe("Inova");
    expect(l.weight).toBe(0.3);
    expect(l.stock_quantity).toBe(12);
    expect(l.is_blocked).toBe(false);
    expect(l.images.length).toBe(3);
  });
  it("bloqueia com menos de 3 fotos e celular", () => {
    expect(linhaDoProdutoApi(base({ imagens: fotos.slice(0, 2) }), "x").is_blocked).toBe(true);
    expect(linhaDoProdutoApi(base({ nome: "Smartphone Xyz 128GB" }), "x").is_blocked).toBe(true);
  });
  it("usa o preço promocional só quando menor", () => {
    expect(precoDaApi(base({ preco_promocional: 30 }))).toBe(30);
    expect(precoDaApi(base({ preco_promocional: 50 }))).toBe(40);
  });
  it("limpa HTML da descrição e prefere a longa", () => {
    expect(descricaoDaApi({ descricao_html: "<p>Oi&amp;tchau</p><br>fim" })).toBe("Oi&tchau\n\nfim");
    expect(descricaoDaApi({ descricao: "curta", descricao_longa: "longa" })).toBe("longa");
    expect(descricaoDaApi({})).toBeNull();
  });
  it("só cria produto livre, ativo, com estoque, preço e sem variações reais", () => {
    const vazio = new Set<string>();
    expect(motivoParaNaoCriar(base(), vazio, vazio)).toBeNull();
    expect(motivoParaNaoCriar(base(), new Set(["p1"]), vazio)).toBe("ja_usado");
    expect(motivoParaNaoCriar(base(), vazio, new Set([externalIdDaApi("p1")]))).toBe("ja_criado");
    expect(motivoParaNaoCriar(base({ status: "PAUSADO" }), vazio, vazio)).toBe("inativo");
    expect(motivoParaNaoCriar(base({ estoque: { disponivel: true, quantidade: 0 } }), vazio, vazio)).toBe("sem_estoque");
    expect(motivoParaNaoCriar(base({ preco: 0 }), vazio, vazio)).toBe("sem_preco");
    const variado = base({ variacoes: [{ id: "v", nome: "Cor", opcoes: [{ id: "a" }, { id: "b" }] }] });
    expect(temVariacoesReais(variado)).toBe(true);
    expect(motivoParaNaoCriar(variado, vazio, vazio)).toBe("variacoes");
    expect(temVariacoesReais(base({ variacoes: [{ id: "v", nome: "Cor", opcoes: [{ id: "a" }] }] }))).toBe(false);
  });
});
