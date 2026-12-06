import { describe, expect, it } from "vitest";
import { acharNicho, querCriarLoja, querVenderNoMl } from "@/lib/vendaNoMl";

describe("querVenderNoMl", () => {
  it.each([
    "quero vender no mercado livre",
    "Quero começar a vender no Mercado Livre",
    "Quero vender acessórios para pet no Mercado Livre",
    "Me ajuda a achar um produto para vender de cozinha",
    "Quero vender produtos de beleza sem ter estoque",
    "Quero achar um produto para vender sem estoque no nicho de ",
    "Quero vender outro tipo de produto",
  ])("reconhece: %s", (frase) => expect(querVenderNoMl(frase)).toBe(true));

  it.each([
    "como conectar o mercado livre?",
    "quero criar uma loja de roupas",
    "oi, tudo bem?",
    "onde vejo meus pedidos",
  ])("ignora: %s", (frase) => expect(querVenderNoMl(frase)).toBe(false));
});

describe("pedido de loja depois da pergunta de venda", () => {
  it("não entra no fluxo de anúncio", () => {
    const frase = "quero criar uma loja de produtos eletronicos";
    expect(querCriarLoja(frase)).toBe(true);
    expect(querVenderNoMl(frase)).toBe(false);
  });
});

describe("acharNicho", () => {
  it("acha o nicho pelas palavras da frase", () => {
    expect(acharNicho("Quero vender acessórios para pet no Mercado Livre")?.id).toBe("pets");
    expect(acharNicho("Quero vender Beleza e cosméticos no Mercado Livre")?.id).toBe("beleza-cosmeticos");
    expect(acharNicho("fone bluetooth")?.id).toBe("eletronicos-acessorios");
  });

  it("não inventa nicho em frase sem nicho", () => {
    expect(acharNicho("quero vender no mercado livre")).toBeNull();
    expect(acharNicho("Quero vender outro tipo de produto")).toBeNull();
  });
});
