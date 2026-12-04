import { describe, it, expect, beforeEach } from "vitest";
import { veioDaPaginaDeVendas } from "./ofertaBoasVindas";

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
