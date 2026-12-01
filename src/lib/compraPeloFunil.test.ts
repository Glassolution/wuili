import { afterEach, describe, expect, it } from "vitest";
import { escolheuPlanoNoFunil, limparEscolhaNoFunil, marcarEscolhaNoFunil } from "./compraPeloFunil";

describe("compra pelo funil", () => {
  afterEach(() => window.localStorage.clear());

  it("sem escolha no funil, a compra não é do funil", () => {
    expect(escolheuPlanoNoFunil()).toBe(false);
  });

  it("vale por 3 dias depois de escolher o plano", () => {
    const agora = Date.UTC(2026, 11, 1, 12);
    marcarEscolhaNoFunil(agora);
    expect(escolheuPlanoNoFunil(agora + 60_000)).toBe(true);
    expect(escolheuPlanoNoFunil(agora + 3 * 24 * 60 * 60 * 1000)).toBe(true);
    expect(escolheuPlanoNoFunil(agora + 3 * 24 * 60 * 60 * 1000 + 1)).toBe(false);
  });

  it("depois de limpar, a próxima compra segue o caminho normal", () => {
    marcarEscolhaNoFunil();
    limparEscolhaNoFunil();
    expect(escolheuPlanoNoFunil()).toBe(false);
  });
});
