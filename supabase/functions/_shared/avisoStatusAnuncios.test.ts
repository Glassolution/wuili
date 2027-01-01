import { describe, expect, it } from "vitest";
import { avisoDasMudancas } from "./avisoStatusAnuncios";

const m = (agora: string, id = "1") => ({ id, ml_item_id: `MLB${id}`, title: "Fone", antes: "active", agora });

describe("um aviso por vendedor", () => {
  it("uma mudança continua com o nome do produto", () => {
    expect(avisoDasMudancas([m("paused")])).toMatchObject({ type: "product_paused", message: "Fone foi pausado." });
  });
  it("muitas mudanças viram um resumo só", () => {
    const a = avisoDasMudancas([...Array.from({ length: 40 }, (_, i) => m("paused", String(i))), m("active", "x"), m("closed", "y")]);
    expect(a?.message).toBe("Dos seus anúncios, 40 foram pausados e 1 voltou a ficar ativo. Veja em Publicações.");
  });
  it("encerrado não gera aviso", () => expect(avisoDasMudancas([m("closed")])).toBeNull());
});
