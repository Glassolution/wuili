import { describe, it, expect } from "vitest";
import { categoriasDaApi, descricaoDaApi, marcaDaApi, medidasDaApi, perfilParaCriar } from "./c7Perfil";

const cdn = (n: string) => `https://cdn.c7integra.com.br/p/${n}.jpg`;
const completo = {
  id: "cm1",
  nome: "Garrafa Térmica Inox 500ml",
  descricao: "<p>Garrafa térmica de aço inox com tampa rosqueável, mantém a bebida quente por 12 horas e gelada por 24 horas. Ideal para o dia a dia.</p>",
  descricao_curta: "Garrafa inox",
  imagens: [{ url: cdn("garrafa-frente-001") }, { url: cdn("garrafa-lado-002") }, { url: cdn("garrafa-tampa-003") }],
  categorias: [{ id: 3, nome: "Casa e Cozinha" }],
  marca: { nome: "Térmicos BR" },
  dimensoes: { peso: 0.4, altura: 25, largura: 8, comprimento: 8 },
  ncm: "9617.00.10",
};
const pobre = { id: "cm2", nome: "Produto Sem Nada", imagens: [cdn("unica-foto-xyz")] };

describe("campos para criar produto", () => {
  it("acha a descrição mais longa e tira o HTML", () => {
    const d = descricaoDaApi(completo);
    expect(d.campo).toBe("descricao");
    expect(d.texto?.startsWith("Garrafa térmica de aço inox")).toBe(true);
    expect(d.texto).not.toContain("<p>");
  });
  it("categoria, marca e medidas em formatos variados", () => {
    expect(categoriasDaApi(completo)).toEqual(["Casa e Cozinha"]);
    expect(categoriasDaApi({ categoria: "Brinquedos" })).toEqual(["Brinquedos"]);
    expect(marcaDaApi(completo)).toBe("Térmicos BR");
    expect(marcaDaApi({ marca: "Sandisk" })).toBe("Sandisk");
    expect(medidasDaApi(completo)).toMatchObject({ peso: true, medidas: true });
    expect(medidasDaApi(pobre)).toMatchObject({ peso: false, medidas: false });
  });
  it("perfil conta o que dá para criar", () => {
    const r = perfilParaCriar([completo, pobre], [completo, pobre]);
    expect(r.fotos).toEqual({ com_3_ou_mais: 1, com_pelo_menos_1: 2, sem_foto: 0 });
    expect(r.descricao).toMatchObject({ com_descricao: 1, com_100_caracteres_ou_mais: 1 });
    expect(r.categoria.com_categoria).toBe(1);
    expect(r.peso_e_medidas).toMatchObject({ com_peso: 1, com_3_medidas: 1 });
    expect(r.ncm.com_ncm_8_digitos).toBe(1);
    expect(r.campos_do_produto_na_api).toMatchObject({ id: 2, nome: 2, imagens: 2 });
  });
});
