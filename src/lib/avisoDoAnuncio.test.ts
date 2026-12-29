import { describe, expect, it } from "vitest";
import { avisoDoAnuncio } from "./avisoDoAnuncio";

describe("avisoDoAnuncio", () => {
  it("preço recusado mostra custo e sugestão", () => {
    const a = avisoDoAnuncio({ status: "active", preco_recusado_custo: 30, preco_sugerido: 75 });
    expect(a?.sugerido).toBe(75);
    expect(a?.completo).toMatch(/30,00.*75,00/);
  });
  it("fim do plano explica a pausa; o resto não mostra nada", () => {
    expect(avisoDoAnuncio({ status: "paused", paused_reason: "assinatura_encerrada" })?.completo).toContain("plano acabou");
    expect(avisoDoAnuncio({ status: "active", paused_reason: "assinatura_encerrada" })).toBeNull();
    expect(avisoDoAnuncio({ status: "closed", preco_recusado_custo: 30, preco_sugerido: 75 })).toBeNull();
    expect(avisoDoAnuncio({ status: "active" })).toBeNull();
  });
});
