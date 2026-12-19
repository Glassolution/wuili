import { describe, expect, it } from "vitest";
import { valorDaRecarga } from "./c7Api";

describe("valor da recarga", () => {
  it("mínimo de R$ 10; o resto vira troco", () => {
    expect(valorDaRecarga(3.2)).toBe(10);
    expect(valorDaRecarga(0)).toBe(10);
  });
  it("acima do mínimo, arredonda o centavo para cima", () => {
    expect(valorDaRecarga(17.5)).toBe(17.5);
    expect(valorDaRecarga(12.341)).toBe(12.35);
    expect(valorDaRecarga(0.1 + 10.2)).toBe(10.3);
  });
});
