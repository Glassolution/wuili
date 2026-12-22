import { describe, expect, it } from "vitest";
import { e2eValido, normalizarE2e } from "./c7E2e";

const E2E = "E12345678202612221500ABCDEFGHIJK";
describe("E2E do saque manual (0108)", () => {
  it("aceita colado com espaços, hífens, pontos, quebras de linha e minúsculas", () => {
    for (const t of [E2E, E2E.toLowerCase(), "E1234 5678 2026 1222 1500 ABCD EFGH IJK", "E12345678-202612221500-ABCDEFGHIJK", " e12345678.202612221500.abcdefghijk\n", "E12345678–202612221500—ABCDEFGHIJK"]) {
      expect(normalizarE2e(t)).toBe(E2E);
      expect(e2eValido(t)).toBe(true);
    }
  });
  it("recusa tamanho errado, sem o E ou data com letra", () => {
    expect(e2eValido(E2E.slice(0, 31))).toBe(false);
    expect(e2eValido(`X${E2E.slice(1)}`)).toBe(false);
    expect(e2eValido("E12345678A02612221500ABCDEFGHIJK")).toBe(false);
  });
});
