import { describe, expect, it } from "vitest";

import {
  alternarFavorito,
  colocarNaSacola,
  destinoDoMenu,
  emailValido,
  filtrarCatalogo,
  lerDestino,
  lerEstadoDaLoja,
  mudarQuantidade,
  pecasParecidas,
  totalDaSacola,
} from "@/lib/lojaModa";
import type { ItemDoPalco } from "@/lib/palcoDoSite";

const itens: ItemDoPalco[] = [
  { titulo: "Legging Compress", preco: 129.9, imagem: null },
  { titulo: "Top Nadador", preco: 79.9, imagem: null },
  { titulo: "Legging Cós Alto", preco: 99.9, imagem: null },
  { titulo: "Short Treino", preco: null, imagem: null },
  { titulo: "Jaqueta corta-vento", preco: 189, imagem: null, categoria: "Casacos" },
];

describe("links da loja de moda", () => {
  it("lê o destino dos links da vitrine", () => {
    expect(lerDestino("catalogo")).toEqual({ tipo: "catalogo", categoria: null });
    expect(lerDestino("catalogo:Leggings")).toEqual({ tipo: "catalogo", categoria: "Leggings" });
    expect(lerDestino("produto:3")).toEqual({ tipo: "produto", indice: 3 });
    expect(lerDestino("busca")).toEqual({ tipo: "busca" });
    expect(lerDestino("produto:x")).toBeNull();
    expect(lerDestino("qualquer")).toBeNull();
    expect(lerDestino(null)).toBeNull();
  });

  it("o menu leva às páginas fixas e às categorias", () => {
    const categorias = ["Leggings", "Tops"];
    expect(destinoDoMenu("Início", categorias)).toBe("inicio");
    expect(destinoDoMenu("Produtos", categorias)).toBe("catalogo");
    expect(destinoDoMenu("Todos os produtos", categorias)).toBe("catalogo");
    expect(destinoDoMenu("Sobre", categorias)).toBe("sobre");
    expect(destinoDoMenu("Contato", categorias)).toBe("contato");
    expect(destinoDoMenu("Leggings", categorias)).toBe("catalogo:Leggings");
  });
});

describe("catálogo", () => {
  it("filtra pela categoria (a mesma dos cartões) e guarda o índice original", () => {
    expect(filtrarCatalogo(itens, { categoria: "Leggings" }).map((x) => x.indice)).toEqual([0, 2]);
    expect(filtrarCatalogo(itens, { categoria: "Casacos" }).map((x) => x.indice)).toEqual([4]);
  });

  it("busca sem acento e por todas as palavras", () => {
    expect(filtrarCatalogo(itens, { busca: "cos alto" }).map((x) => x.indice)).toEqual([2]);
    expect(filtrarCatalogo(itens, { busca: "LEGGING" }).map((x) => x.indice)).toEqual([0, 2]);
    expect(filtrarCatalogo(itens, { busca: "casacos" }).map((x) => x.indice)).toEqual([4]);
    expect(filtrarCatalogo(itens, { busca: "vestido" })).toEqual([]);
  });

  it("ordena por preço com as peças sem preço no fim, e por nome", () => {
    expect(filtrarCatalogo(itens, { ordem: "menor" }).map((x) => x.indice)).toEqual([1, 2, 0, 4, 3]);
    expect(filtrarCatalogo(itens, { ordem: "maior" }).map((x) => x.indice)).toEqual([4, 0, 2, 1, 3]);
    expect(filtrarCatalogo(itens, { ordem: "nome" }).map((x) => x.item.titulo)[0]).toBe("Jaqueta corta-vento");
  });

  it("peças parecidas começam pela mesma categoria e não repetem a peça", () => {
    expect(pecasParecidas(itens, 0, 3).map((x) => x.indice)).toEqual([2, 1, 3]);
    expect(pecasParecidas(itens, 9)).toEqual([]);
  });
});

describe("sacola, favoritos e cliente", () => {
  it("soma quantidades da mesma peça e remove com zero", () => {
    let s = colocarNaSacola([], 0);
    s = colocarNaSacola(s, 0, 2);
    s = colocarNaSacola(s, 1);
    expect(s).toEqual([
      { indice: 0, quantidade: 3 },
      { indice: 1, quantidade: 1 },
    ]);
    expect(mudarQuantidade(s, 0, 0)).toEqual([{ indice: 1, quantidade: 1 }]);
  });

  it("o total soma só preços reais e avisa peça sem preço", () => {
    expect(totalDaSacola([{ indice: 0, quantidade: 2 }, { indice: 1, quantidade: 1 }], itens)).toEqual({ total: 339.7, pecas: 3, semPreco: false });
    expect(totalDaSacola([{ indice: 3, quantidade: 1 }, { indice: 42, quantidade: 1 }], itens)).toEqual({ total: 0, pecas: 1, semPreco: true });
  });

  it("favoritar alterna", () => {
    expect(alternarFavorito([1], 2)).toEqual([1, 2]);
    expect(alternarFavorito([1, 2], 1)).toEqual([2]);
  });

  it("lê o que ficou guardado e ignora dado quebrado", () => {
    expect(lerEstadoDaLoja(null)).toEqual({ sacola: [], favoritos: [], cliente: null });
    expect(lerEstadoDaLoja("{oops")).toEqual({ sacola: [], favoritos: [], cliente: null });
    const ok = lerEstadoDaLoja(JSON.stringify({ sacola: [{ indice: 1, quantidade: 2 }, { indice: "x" }], favoritos: [3, "a"], cliente: { nome: "Ana", email: "ana@exemplo.com" } }));
    expect(ok).toEqual({ sacola: [{ indice: 1, quantidade: 2 }], favoritos: [3], cliente: { nome: "Ana", email: "ana@exemplo.com" } });
    expect(lerEstadoDaLoja(JSON.stringify({ cliente: { nome: "Ana", email: "sem-arroba" } })).cliente).toBeNull();
    expect(emailValido("a@b.co")).toBe(true);
  });
});
