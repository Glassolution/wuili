import { describe, it, expect, beforeEach } from "vitest";
import { veioDaPaginaDeVendas, ofertaValendo } from "./ofertaBoasVindas";

const criada = "2026-12-02T19:00:00Z";
const h = 3600 * 1000;
const t = new Date(criada).getTime();

describe("veioDaPaginaDeVendas", () => {
  beforeEach(() => window.localStorage.clear());
  it("visita antiga ao /vender não tira o 15% da conta nova", () => {
    expect(veioDaPaginaDeVendas(criada, t - 72 * h)).toBe(false);
  });
  it("visita recente ao /vender fica com o 30%", () => {
    expect(veioDaPaginaDeVendas(criada, t - 1 * h)).toBe(true);
  });
  it("sem visita, vale o 15%", () => {
    expect(veioDaPaginaDeVendas(criada, null)).toBe(false);
  });
});

describe("oferta desativada", () => {
  it("não oferece desconto a conta nova nem em prévia", () => {
    const contaCriadaEm = "2026-12-03T19:45:00Z";
    for (const previa of [false, true]) {
      expect(ofertaValendo({ contaCriadaEm, jaPagou: false, agora: Date.parse(contaCriadaEm), previa })).toBe(false);
    }
  });
});
