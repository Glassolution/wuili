import { describe, expect, it } from "vitest";
import { CATEGORIAS_VELO, classificarProduto, colunasDeCategoria, etiquetaDaC7 } from "./categoriasVelo.ts";

const cat = (titulo: string, c7Categoria: string | null = null, mlCategoryId: string | null = null) =>
  classificarProduto({ titulo, c7Categoria, mlCategoryId });

describe("categoriasVelo", () => {
  it("não tem 'Fora de Estoque', 'Outros' nem campanha na lista", () => {
    for (const nome of ["Fora de Estoque", "Outros", "Produtos diversos", "Mais vendidos", "Copa do Mundo"]) {
      expect(CATEGORIAS_VELO as readonly string[]).not.toContain(nome);
    }
    expect(new Set(CATEGORIAS_VELO).size).toBe(CATEGORIAS_VELO.length);
  });

  // Títulos reais do catálogo, inclusive os que já caíram no lugar errado.
  it.each([
    ["Repetidor De Sinal Amplificador Wirelles Wifi Potente Rápido", "Pet", "Informática"],
    ["Câmera De Endoscópica 1080p C Cabo Semi-rígido 5m", "Fora de Estoque", "Ferramentas"],
    ["Jogo De Panelas Antiaderente Revestimento Em Cerâmica", "Outros", "Cozinha"],
    ["Carregador Sem Fio Magnetico 3 Em 1 15w Celular Fone Relogio", null, "Celulares e Tablets"],
    ["Fire Tv Stick 4k Plus Wifi6 Jogue Xbox Game Pass", "Games", "TV e Vídeo"],
    ["Boneco Quebra-nozes Soldados Natal Enfeite Árvore", "Produto de Natal", "Festas e Decoração"],
    ["Fone De Ouvido Capacete Moto Bluetooth Sem Fio Prova De Água", "Fones de Ouvido", "Automotivo e Motos"],
    ["Camisa Do Brasil Masculina Copa 2026", "Copa do Mundo", "Moda e Acessórios"],
    ["Garrafa Termica Magsafe Fitness Suporte Smartphone", null, "Cozinha"],
    ["Smartphone Xiaomi Redmi 15c 128gb 6gb Ram", null, "Celulares e Tablets"],
    ["Ring Light Led Portatil 20w Suporte Celular Vlog", null, "Foto e Criação de Conteúdo"],
  ])("%s", (titulo, c7, esperado) => {
    expect(cat(titulo, c7).categoria).toBe(esperado);
  });

  it("campanha da C7 vira etiqueta e nunca decide a categoria", () => {
    expect(etiquetaDaC7("Produto de Natal")).toBe("Natal");
    expect(etiquetaDaC7("Copa do Mundo")).toBe("Copa do Mundo");
    expect(etiquetaDaC7("Informática")).toBeNull();
    expect(cat("Xyz sem pista nenhuma", "Copa do Mundo")).toMatchObject({ por: "padrao", duvidoso: true });
  });

  it("sem pista no título, usa a categoria da C7 e marca como duvidoso", () => {
    expect(cat("Xyz sem pista nenhuma", "Brinquedos")).toMatchObject({ categoria: "Brinquedos e Jogos", por: "c7", duvidoso: true });
  });

  it("guarda o nome cru da C7 e reclassificar dá o mesmo resultado", () => {
    const a = colunasDeCategoria({ titulo: "Mouse sem fio", mlCategoryId: null, c7Categoria: " Fora de Estoque " });
    expect(a).toEqual({ category: "Informática", c7_category: "Fora de Estoque", etiqueta: null, category_regra: 1 });
    expect(colunasDeCategoria({ titulo: "Mouse sem fio", mlCategoryId: null, c7Categoria: a.c7_category })).toEqual(a);
  });
});
