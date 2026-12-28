import { describe, expect, it } from "vitest";
import {
  PRICE_OPTIONS,
  matchesPriceRange,
  priceRangeFor,
  type PriceOption,
} from "./catalogFilters";

describe("catalogFilters — faixa de preço", () => {
  it('não filtra em "Todos os preços"', () => {
    expect(priceRangeFor("Todos os preços")).toBeNull();
    expect(matchesPriceRange(0, "Todos os preços")).toBe(true);
    expect(matchesPriceRange(9999, "Todos os preços")).toBe(true);
  });

  it("trata as bordas sem sobreposição entre faixas", () => {
    // Exatamente R$ 50 pertence só a "Até R$ 50"
    expect(matchesPriceRange(50, "Até R$ 50")).toBe(true);
    expect(matchesPriceRange(50, "R$ 50-150")).toBe(false);

    // Exatamente R$ 150 pertence só a "R$ 50-150"
    expect(matchesPriceRange(150, "R$ 50-150")).toBe(true);
    expect(matchesPriceRange(150, "Acima de R$ 150")).toBe(false);

    expect(matchesPriceRange(50.01, "R$ 50-150")).toBe(true);
    expect(matchesPriceRange(150.01, "Acima de R$ 150")).toBe(true);
  });

  it("cobre toda a reta: todo preço cai em exatamente uma faixa", () => {
    const faixas = PRICE_OPTIONS.filter((o) => o !== "Todos os preços") as PriceOption[];
    for (const price of [0, 1, 25, 49.99, 50, 50.01, 100, 149.99, 150, 150.01, 1000]) {
      const hits = faixas.filter((option) => matchesPriceRange(price, option));
      expect(hits, `R$ ${price} casou com ${hits.length} faixas`).toHaveLength(1);
    }
  });

  it("expõe min exclusivo e max inclusivo para a query", () => {
    expect(priceRangeFor("Até R$ 50")).toEqual({ max: 50 });
    expect(priceRangeFor("R$ 50-150")).toEqual({ min: 50, max: 150 });
    expect(priceRangeFor("Acima de R$ 150")).toEqual({ min: 150 });
  });
});
