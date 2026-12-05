import { describe, expect, it } from "vitest";
import { ehLinhaLeve, linhaDasVariedades } from "@/lib/construcaoDaLoja";
import { montarMontagem, paginasDaMontagem, textosDaVitrineLeve } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";

const base: DadosDoPalco = {
  nome: "Brisa", logo: null, capa: null, destaque: "#7FA6C9", fundo: null, fonte: "Manrope", etiqueta: "Cuidado pessoal",
  subtitulo: "Cuidado diário.", menu: ["Catálogo", "Sobre nós", "Contato"], botao: "Comprar", tituloDaSecao: "Produtos",
  itens: [
    { titulo: "Difusor de aromas", imagem: "a.png", preco: 93, categoria: "Aromas" },
    { titulo: "Kit de pincéis", imagem: "b.png", preco: 60, categoria: "Maquiagem" },
  ],
  variedades: true,
};

describe("Vitrine leve", () => {
  it("separa as lojas pelo tipo de produto", () => {
    expect(ehLinhaLeve("Cuidado com a pele")).toBe(true);
    expect(ehLinhaLeve("Casa e cozinha")).toBe(true);
    expect(ehLinhaLeve("Pet")).toBe(true);
    expect(ehLinhaLeve("Eletrônicos e fones")).toBe(false);
    expect(ehLinhaLeve("Ferramentas")).toBe(false);
  });

  it("linha leve usa a Vitrine leve; sem linha ou tech, a Vitrine variedades", () => {
    expect(montarMontagem({ ...base, linha: "leve" }).modelo).toBe("vitrine-leve");
    expect(montarMontagem({ ...base, linha: "tech" }).modelo).toBe("vitrine-variedades");
    expect(montarMontagem(base).modelo).toBe("vitrine-variedades");
    expect(montarMontagem({ ...base, linha: "leve", moda: true }).modelo).toBe("vitrine-moda");
  });

  it("textos sem promessa de desconto, frete ou número inventado", () => {
    const textos = Object.values(textosDaVitrineLeve({ ...base, linha: "leve" })).flat().join(" ");
    expect(textos).not.toMatch(/desconto|frete|gr[áa]tis|%|\boff\b|parcel/i);
  });

  it("as duas lojas de variedades ganham as outras páginas, como a de moda", () => {
    for (const linha of ["leve", "tech"] as const) {
      const paginas = paginasDaMontagem(montarMontagem({ ...base, linha })).map((p) => p.pagina);
      expect(paginas).toEqual(["catalogo", "produto", "busca", "entrar", "sacola", "contato"]);
    }
    expect(paginasDaMontagem(montarMontagem({ ...base, linha: "leve", itens: [] })).map((p) => p.pagina)).not.toContain("produto");
  });

  it("Vitrine minimalista: escolha da pessoa primeiro, senão a personalidade", () => {
    expect(linhaDasVariedades({ nicho: "fones", modeloDaLoja: "minimalista" })).toBe("minimal");
    expect(linhaDasVariedades({ nicho: "fones", estilo: "Ousada", modeloDaLoja: "leve" })).toBe("leve");
    expect(linhaDasVariedades({ nicho: "cuidado com a pele", estilo: "Minimalista" })).toBe("minimal");
    expect(linhaDasVariedades({ nicho: "cuidado com a pele", estilo: "Acolhedora" })).toBe("leve");
    expect(linhaDasVariedades({ nicho: "fones", estilo: "Ousada" })).toBe("tech");
    const m = montarMontagem({ ...base, linha: "minimal" });
    expect(m.modelo).toBe("vitrine-minimal");
    expect(paginasDaMontagem(m).map((p) => p.pagina)).toContain("produto");
  });
});

describe("fotos de estúdio da vitrine minimalista", () => {
  it("escolhe até 4 produtos com foto https, na ordem", async () => {
    const { indicesDaCapaMinimal } = await import("@/lib/construcaoDaLoja");
    const p = (imagem: string | null) => ({ imagem });
    expect(indicesDaCapaMinimal([p(null), p("https://a/1.jpg"), p("http://a/2.jpg"), p("https://a/3.jpg"), p("https://a/4.jpg"), p("https://a/5.jpg"), p("https://a/6.jpg")])).toEqual([1, 3, 4, 5]);
  });
  it("a foto de estúdio vale mais que a do catálogo, sem apagar a original", async () => {
    const { fotoDoItem } = await import("@/lib/palcoDoSite");
    expect(fotoDoItem({ imagem: "https://a/1.jpg", estudio: "https://b/1.webp" })).toBe("https://b/1.webp");
    expect(fotoDoItem({ imagem: "https://a/1.jpg" })).toBe("https://a/1.jpg");
  });
});
