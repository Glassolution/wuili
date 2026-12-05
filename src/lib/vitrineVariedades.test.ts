import { describe, expect, it } from "vitest";
import { montarMontagem, textosDaVitrineVariedades } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";

const base: DadosDoPalco = {
  nome: "Voltra", logo: null, capa: null, destaque: "#6D4AFF", fundo: null, fonte: "Inter", etiqueta: "Eletrônicos",
  subtitulo: "Tudo de eletrônicos em um só lugar.", menu: ["Loja", "Categorias", "Sobre", "Contato"], botao: "Ver produtos",
  tituloDaSecao: "Produtos",
  itens: [
    { titulo: "Fone bluetooth", imagem: "a.png", preco: 90, categoria: "Fones de Ouvido" },
    { titulo: "Caixa de som", imagem: "b.png", preco: 150, categoria: "Áudio" },
    { titulo: "Carregador", imagem: "c.png", preco: 40, categoria: "Acessórios" },
  ],
};

describe("Vitrine variedades", () => {
  it("loja de variedades usa o modelo próprio; moda continua na Vitrine moda", () => {
    expect(montarMontagem({ ...base, variedades: true }).modelo).toBe("vitrine-variedades");
    expect(montarMontagem({ ...base, variedades: true, moda: true }).modelo).toBe("vitrine-moda");
    expect(montarMontagem(base).modelo).toBe("vitrine-editorial");
  });

  it("um cartão por categoria real e um por produto na grade", () => {
    const m = montarMontagem({ ...base, variedades: true });
    expect(Object.keys(m.trocas).filter((c) => c.startsWith("categoria."))).toHaveLength(3);
    expect(Object.keys(m.trocas).filter((c) => c.startsWith("produto."))).toHaveLength(3);
  });

  it("textos sem promessa de desconto, frete ou número inventado", () => {
    const textos = Object.values(textosDaVitrineVariedades({ ...base, variedades: true })).flat().join(" ");
    expect(textos).not.toMatch(/desconto|frete|gr[áa]tis|%|\boff\b|parcel/i);
  });
});
