import { describe, expect, it } from "vitest";
import { corpoDeReativacao, leituraDoCorpo, quantidadeMenor, quedaEmMassa, ultimaPassagem, type Leitura } from "./estoqueConferencia";

const lida = (quantidade: number, temVariacoes = false) => ({ ok: true, status: "active", quantidade, temVariacoes }) as Extract<Leitura, { ok: true }>;

describe("leitura do anúncio", () => {
  it("lê status, quantidade e se tem variações", () => {
    expect(leituraDoCorpo({ id: "A", status: "active", available_quantity: 7 })).toEqual(lida(7));
    expect(leituraDoCorpo({ id: "A", status: "active", available_quantity: 7, variations: [{ id: 1 }] })).toEqual(lida(7, true));
  });
  it("corpo ausente ou incompleto é sem resposta, nunca estoque zero", () => {
    for (const c of [undefined, {}, { id: "A", status: "active" }, { id: "A", available_quantity: 3 }]) {
      expect(leituraDoCorpo(c)).toEqual({ ok: false, motivo: "ml_sem_resposta" });
    }
  });
});

describe("quantidade", () => {
  it("só diminui, nunca aumenta", () => {
    expect(quantidadeMenor(lida(50), 49)).toBe(49);
    expect(quantidadeMenor(lida(50), 50)).toBeNull();
    expect(quantidadeMenor(lida(1), 500)).toBeNull();
    expect(quantidadeMenor(lida(0), 500)).toBeNull();
  });
  it("não mexe em anúncio com variações", () => expect(quantidadeMenor(lida(99, true), 1)).toBeNull());
  it("reativa sem mudar a quantidade que o vendedor escolheu", () => {
    expect(corpoDeReativacao(lida(3), 20)).toEqual({ status: "active" });
    expect(corpoDeReativacao(lida(30), 20)).toEqual({ status: "active", available_quantity: 20 });
    expect(corpoDeReativacao(lida(0), 20)).toEqual({ status: "active", available_quantity: 20 });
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
