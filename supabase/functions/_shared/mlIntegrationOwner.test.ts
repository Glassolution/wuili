import { describe, expect, it } from "vitest";
import { escolherDonoDaVenda, ordenarIntegracoes } from "./mlIntegrationOwner";

const antiga = { user_id: "antiga", updated_at: "2026-11-09T20:09:15Z", refresh_failed_at: null };
const atual = { user_id: "atual", updated_at: "2026-12-19T22:20:24Z", refresh_failed_at: null };

describe("conta ML ligada a duas contas Velo", () => {
  it("tenta primeiro a conexão usada mais recentemente", () => {
    expect(ordenarIntegracoes([antiga, atual]).map((c) => c.user_id)).toEqual(["atual", "antiga"]);
  });

  it("deixa por último a conexão com token morto, mesmo sendo mais nova", () => {
    const morta = { ...atual, user_id: "morta", refresh_failed_at: "2026-12-19T23:00:00Z" };
    expect(ordenarIntegracoes([morta, antiga]).map((c) => c.user_id)).toEqual(["antiga", "morta"]);
  });

  it("a venda vai para a conta que publicou o anúncio", () => {
    expect(escolherDonoDaVenda([atual, antiga], ["antiga"], "atual")).toBe("antiga");
  });

  it("sem anúncio conhecido, a venda vai para a conta cujo token funcionou", () => {
    expect(escolherDonoDaVenda([atual, antiga], [], "atual")).toBe("atual");
  });
});
