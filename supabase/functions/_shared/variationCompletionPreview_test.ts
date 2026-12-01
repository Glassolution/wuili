import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { OpcaoDaFornecedora } from "./supplierOptions.ts";
import { buildVariationCompletionPreview, suggestedOptionPrice } from "./variationCompletionPreview.ts";

const option = (valor: string, custo: number, estoque: number | null = 10): OpcaoDaFornecedora => ({
  chave: `Cor: ${valor}`,
  nome: "Cor",
  valor,
  custo,
  estoque,
  sku: null,
});

const colorAttr = { id: "COLOR", name: "Cor", tags: { allow_variations: true } };
const variation = (id: number, valor: string, price: number) => ({
  id,
  price,
  attribute_combinations: [{ id: "COLOR", value_name: valor }],
});

Deno.test("preço sugerido usa o custo individual vezes dois", () => {
  assertEquals(suggestedOptionPrice(17.35), 34.7);
  assertEquals(suggestedOptionPrice(43), 86);

  const preview = buildVariationCompletionPreview({
    options: [option("Azul", 10), option("Vermelho", 25)],
    existingVariations: [variation(1, "Azul", 20), variation(2, "Vermelho", 20)],
    categoryAttrs: [colorAttr],
    itemStatus: "active",
    soldQuantity: 0,
  });
  assertEquals(preview.status, "precos_divergentes");
  assertEquals(preview.opcoes.map((item) => item.preco_sugerido), [20, 50]);
  assertEquals(preview.totais.precos_divergentes, 1);
});

Deno.test("reconhece opções existentes e aponta somente as faltantes", () => {
  const preview = buildVariationCompletionPreview({
    options: [option("Azul", 10), option("Verde", 12), option("Preto", 14)],
    existingVariations: [variation(11, "Azul", 20), variation(12, "Preto", 28)],
    categoryAttrs: [colorAttr],
    itemStatus: "active",
    soldQuantity: 0,
  });
  assertEquals(preview.status, "incompleto");
  assertEquals(preview.totais.publicadas, 2);
  assertEquals(preview.totais.faltando, 1);
  assertEquals(preview.opcoes.find((item) => item.valor === "Verde")?.preco_sugerido, 24);
});

Deno.test("opção sem estoque não entra como faltante para publicar", () => {
  const preview = buildVariationCompletionPreview({
    options: [option("Azul", 10), option("Verde", 12, 0)],
    existingVariations: [variation(11, "Azul", 20)],
    categoryAttrs: [colorAttr],
    itemStatus: "active",
    soldQuantity: 0,
  });
  assertEquals(preview.status, "completo");
  assertEquals(preview.totais.faltando, 0);
  assertEquals(preview.totais.sem_estoque, 1);
});

Deno.test("item simples incompleto e com vendas fica separado para revisão", () => {
  const preview = buildVariationCompletionPreview({
    options: [option("Azul", 10), option("Verde", 12)],
    existingVariations: [],
    categoryAttrs: [colorAttr],
    itemStatus: "active",
    soldQuantity: 3,
  });
  assertEquals(preview.status, "incompleto_com_vendas");
  assertEquals(preview.totais.faltando, 2);
});

Deno.test("variações repetidas para a mesma opção ficam para revisão manual", () => {
  const preview = buildVariationCompletionPreview({
    options: [option("Azul", 10), option("Verde", 12)],
    existingVariations: [variation(11, "Azul", 20), variation(12, "Azul", 20)],
    categoryAttrs: [colorAttr],
    itemStatus: "active",
    soldQuantity: 0,
  });
  assertEquals(preview.status, "revisao_manual");
  assertEquals(preview.totais.revisao_manual, 1);
  assertEquals(preview.totais.publicadas, 0);
});

Deno.test("opções Tipo com valores em volts reconhecem o atributo VOLTAGE", () => {
  const options = ["127v", "220v"].map((valor) => ({
    ...option(valor, 13),
    nome: "Tipo",
    chave: `Tipo: ${valor}`,
  }));
  const preview = buildVariationCompletionPreview({
    options,
    existingVariations: [],
    categoryAttrs: [{ id: "VOLTAGE", name: "Voltagem", tags: { allow_variations: true } }],
    itemStatus: "active",
    soldQuantity: 0,
  });
  assertEquals(preview.opcoes.map((item) => item.atributos_categoria), [["VOLTAGE"], ["VOLTAGE"]]);
  assertEquals(preview.totais.faltando, 2);
});

Deno.test("vários atributos de cor possíveis ficam explícitos para revisão", () => {
  const preview = buildVariationCompletionPreview({
    options: [option("Preto", 43), option("Azul", 43)],
    existingVariations: [],
    categoryAttrs: [
      { id: "STRAP_COLOR", name: "Cor da correia", tags: { allow_variations: true } },
      { id: "BEZEL_COLOR", name: "Cor do bisel", tags: { allow_variations: true } },
    ],
    itemStatus: "active",
    soldQuantity: 0,
  });
  assertEquals(preview.opcoes[0].atributos_categoria, ["STRAP_COLOR", "BEZEL_COLOR"]);
  assertEquals(preview.opcoes[0].categoria_aceita_variacao, true);
});

Deno.test("family_name impede classificar item simples como edição direta", () => {
  const preview = buildVariationCompletionPreview({
    options: [option("Azul", 10), option("Verde", 12)],
    existingVariations: [],
    categoryAttrs: [colorAttr],
    itemStatus: "active",
    soldQuantity: 0,
    hasFamilyName: true,
  });
  assertEquals(preview.status, "catalogo_family_name");
});
