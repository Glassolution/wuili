import { describe, expect, it } from "vitest";
import { atributosCitados, barradoPelaEmbalagem, barradoPeloPreco, causasQueBarram, precoEmReais } from "./mlErroPublicacao";
import { anuncioTemMedidas, atributosDaEmbalagem, IDS_EMBALAGEM, montarPesoMedidas, semEmbalagem, tentativasDeEmbalagem } from "./mlPackage";

// Respostas reais do ML em dezembro/2026.
const descartado = { code: "item.attributes.invalid", type: "warning", message: "Attribute: SELLER_PACKAGE_DIMENSIONS was dropped because does not exists" };
const faltam = { code: "item.attribute.missing.seller.package.dimensions", type: "error", message: "The attributes [seller_package_height, seller_package_width, seller_package_length] are all required" };
const preco = { code: "item.price.invalid", type: "error", message: "Max. decimal precision allowed for currency Real (BRL) is 2. [price: 367.009]" };
const titulo = { code: "item.title.minimum_length", type: "error", message: "Inclua características importantes do produto, como marca, modelo ou categoria." };

describe("medidas da embalagem", () => {
  const pacote = montarPesoMedidas(0.2);

  it("manda os quatro atributos separados, em cm e gramas inteiras", () => {
    expect(atributosDaEmbalagem(pacote)).toEqual([
      { id: "SELLER_PACKAGE_HEIGHT", value_name: "5 cm" },
      { id: "SELLER_PACKAGE_WIDTH", value_name: "15 cm" },
      { id: "SELLER_PACKAGE_LENGTH", value_name: "20 cm" },
      { id: "SELLER_PACKAGE_WEIGHT", value_name: "200 g" },
    ]);
    expect(atributosDaEmbalagem(pacote).map((a) => a.id)).toEqual([...IDS_EMBALAGEM]);
  });

  it("vale para qualquer peso, inclusive quebrado ou ausente", () => {
    for (const peso of [0.0123, 0.4567, 2.3339, 5, 40, null, undefined, 0]) {
      for (const a of atributosDaEmbalagem(montarPesoMedidas(peso, "Casa"), false)) expect(a.value_name).toMatch(/^[1-9]\d*$/);
    }
  });

  it("o anúncio com os quatro conta como tendo medidas", () => {
    expect(anuncioTemMedidas({ attributes: atributosDaEmbalagem(pacote) })).toBe(true);
  });

  it("recusado, tenta número puro e nunca manda sem as medidas", () => {
    const t = tentativasDeEmbalagem(pacote, false);
    expect(t).toHaveLength(1);
    expect(t[0][0].value_name).toBe("5");
    for (const peso of [0.2, null]) {
      for (const attrs of tentativasDeEmbalagem(montarPesoMedidas(peso, "Pet"), true)) expect(anuncioTemMedidas({ attributes: attrs })).toBe(true);
    }
    expect(tentativasDeEmbalagem(pacote, true)[0]).toEqual(atributosDaEmbalagem(pacote));
  });

  it("tira o atributo antigo e não mexe nos outros", () => {
    expect(semEmbalagem([{ id: "BRAND" }, { id: "SELLER_PACKAGE_DIMENSIONS" }, { id: "SELLER_SKU" }])).toEqual([{ id: "BRAND" }, { id: "SELLER_SKU" }]);
  });
});

describe("causa da recusa", () => {
  it("falta de medidas barra; aviso de atributo descartado não", () => {
    expect(barradoPelaEmbalagem({ cause: [descartado, faltam] })).toBe(true);
    expect(barradoPelaEmbalagem({ cause: [descartado, titulo] })).toBe(false);
    expect(barradoPelaEmbalagem({ cause: [descartado] })).toBe(false);
    expect(barradoPelaEmbalagem(null)).toBe(false);
  });

  it("preço errado é preço, não embalagem", () => {
    expect(barradoPeloPreco({ cause: [descartado, preco] })).toBe(true);
    expect(barradoPelaEmbalagem({ cause: [descartado, preco] })).toBe(false);
  });

  it("só avisos: mantém todos para a mensagem não ficar vazia", () => {
    expect(causasQueBarram([descartado])).toEqual([descartado]);
    expect(causasQueBarram("x")).toEqual([]);
  });
});

describe("atributos citados na mensagem", () => {
  it("o id da categoria não vira atributo", () => {
    expect(atributosCitados("The attributes [GTIN] are required for category [MLB456045]")).toEqual(["GTIN"]);
    expect(atributosCitados("[COLOR, SIZE] [MLB11507] [MLA1234]")).toEqual(["COLOR", "SIZE"]);
  });
});

it("preço sai com 2 casas", () => {
  expect(precoEmReais(367.009)).toBe(367.01);
  expect(precoEmReais(49.9)).toBe(49.9);
  expect(precoEmReais(1.005)).toBe(1.01);
});
