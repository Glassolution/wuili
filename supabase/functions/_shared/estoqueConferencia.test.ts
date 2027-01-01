import { describe, expect, it } from "vitest";
import { ajusteDeQuantidade, lerAnuncios, quedaEmMassa, ultimaPassagem, type Leitura } from "./estoqueConferencia";

const lida = (quantidade: number, variacoes: Array<{ id: number; quantidade: number }> = []) =>
  ({ ok: true, status: "active", quantidade, variacoes }) as Extract<Leitura, { ok: true }>;

describe("leitura dos anúncios no Mercado Livre", () => {
  it("separa lido, sem acesso e sem resposta", () => {
    const m = lerAnuncios(["A", "B", "C", "D"], [
      { code: 200, body: { id: "A", status: "active", available_quantity: 7, variations: [] } },
      { code: 404, body: { message: "not found" } },
      { code: 500, body: {} },
    ]);
    expect(m.get("A")).toEqual(lida(7));
    expect(m.get("B")).toEqual({ ok: false, motivo: "ml_sem_acesso" });
    expect(m.get("C")).toEqual({ ok: false, motivo: "ml_sem_resposta" });
    expect(m.get("D")).toEqual({ ok: false, motivo: "ml_sem_resposta" });
  });
  it("resposta quebrada não vira conferência", () => {
    expect(lerAnuncios(["A"], null).get("A")).toEqual({ ok: false, motivo: "ml_sem_resposta" });
  });
});

describe("quando corrigir a quantidade", () => {
  it("corrige sempre que o anúncio oferece mais do que existe", () => {
    expect(ajusteDeQuantidade(lida(50), 49)).toEqual({ available_quantity: 49 });
  });
  it("para menos, só quando falta mais da metade", () => {
    expect(ajusteDeQuantidade(lida(40), 50)).toBeNull();
    expect(ajusteDeQuantidade(lida(10), 50)).toEqual({ available_quantity: 50 });
    expect(ajusteDeQuantidade(lida(0), 1)).toEqual({ available_quantity: 1 });
  });
  it("com variações, a quantidade vai em cada uma", () => {
    const v = lida(20, [{ id: 1, quantidade: 20 }, { id: 2, quantidade: 0 }]);
    expect(ajusteDeQuantidade(v, 21)).toEqual({ variations: [{ id: 1, available_quantity: 10 }, { id: 2, available_quantity: 10 }] });
    expect(ajusteDeQuantidade(lida(20, [{ id: 1, quantidade: 10 }, { id: 2, quantidade: 9 }]), 21)).toBeNull();
  });
});

describe("fila e trava", () => {
  it("quem falhou vai para o fim da fila; quem reconectou volta para a frente", () => {
    expect(ultimaPassagem({ stock_synced_at: null, estoque_motivo: "ml_recusou", estoque_motivo_em: "2027-01-01T00:00:00Z" })).toBeGreaterThan(0);
    expect(ultimaPassagem({ stock_synced_at: null, estoque_motivo: "ml_desconectado", estoque_motivo_em: "2027-01-01T00:00:00Z" })).toBe(0);
  });
  it("a trava só vale com amostra grande", () => {
    expect(quedaEmMassa(3, 1)).toBe(false);
    expect(quedaEmMassa(539, 5)).toBe(false);
    expect(quedaEmMassa(539, 120)).toBe(true);
  });
});
