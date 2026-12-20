import { describe, expect, it } from "vitest";
import { diaDoSaque, ehDiaUtil, feriadosNacionais, prazoDoEnvio, proximoLote, quandoComprar, textoDoDia, textoDoLote } from "./c7Lote";

// Horário de São Paulo = UTC−3.
const sp = (iso: string) => new Date(`${iso}-03:00`);

describe("lotes da C7", () => {
  it("dia útil antes do lote: sai hoje", () => {
    expect(proximoLote(sp("2026-12-21T09:00:00"), false).toISOString()).toBe("2026-12-21T15:00:00.000Z");
    expect(proximoLote(sp("2026-12-21T10:59:00"), true).toISOString()).toBe("2026-12-21T14:00:00.000Z");
  });
  it("depois do lote: próximo dia útil", () => {
    expect(proximoLote(sp("2026-12-21T12:30:00"), false).toISOString()).toBe("2026-12-22T15:00:00.000Z");
    expect(proximoLote(sp("2026-12-21T11:00:00"), true).toISOString()).toBe("2026-12-22T14:00:00.000Z");
  });
  it("sexta depois do lote e fim de semana: segunda", () => {
    expect(proximoLote(sp("2026-12-18T13:00:00"), false).toISOString()).toBe("2026-12-21T15:00:00.000Z");
    expect(proximoLote(sp("2026-12-19T08:00:00"), false).toISOString()).toBe("2026-12-21T15:00:00.000Z");
    expect(proximoLote(sp("2026-12-20T23:59:00"), true).toISOString()).toBe("2026-12-21T14:00:00.000Z");
  });
  it("pula feriado nacional (Natal, Sexta-feira Santa)", () => {
    expect(proximoLote(sp("2026-12-24T13:00:00"), false).toISOString()).toBe("2026-12-28T15:00:00.000Z");
    expect(feriadosNacionais(2027).has("2027-03-26")).toBe(true);
    expect(ehDiaUtil(sp("2027-03-26T12:00:00").getTime())).toBe(false);
    expect(ehDiaUtil(sp("2027-03-25T12:00:00").getTime())).toBe(true);
  });
  it("prazo de despacho do ML antes do lote: compra na hora", () => {
    const agora = sp("2026-12-21T12:30:00");
    expect(quandoComprar(agora, false, "2026-12-21T23:59:00-03:00")).toEqual({ lote_em: agora, na_hora: true });
    expect(quandoComprar(agora, false, "2026-12-23T23:59:00-03:00").na_hora).toBe(false);
    expect(quandoComprar(agora, false, null).lote_em.toISOString()).toBe("2026-12-22T15:00:00.000Z");
  });
  it("lê o prazo do envio do ML", () => {
    expect(prazoDoEnvio({ shipping_option: { estimated_handling_limit: { date: "2026-12-22T00:00:00.000-03:00" } } })).toBe("2026-12-22T00:00:00.000-03:00");
    expect(prazoDoEnvio({ lead_time: { estimated_handling_limit: { date: "2026-12-23T00:00:00.000-03:00" } } })).toBe("2026-12-23T00:00:00.000-03:00");
    expect(prazoDoEnvio({})).toBeNull();
  });
  it("texto da tela", () => {
    expect(textoDoLote(sp("2026-12-21T12:00:00"), sp("2026-12-21T09:00:00"))).toBe("hoje às 12h");
    expect(textoDoLote(sp("2026-12-22T11:00:00"), sp("2026-12-21T20:00:00"))).toBe("amanhã às 11h");
    expect(textoDoLote(sp("2026-12-28T12:00:00"), sp("2026-12-24T13:00:00"))).toBe("segunda (28/12) às 12h");
  });
});

describe("saque semanal", () => {
  it("até quinta: sexta da mesma semana", () => {
    expect(diaDoSaque(sp("2027-01-04T10:00:00"))).toBe("2027-01-08"); // segunda
    expect(diaDoSaque(sp("2027-01-07T23:30:00"))).toBe("2027-01-08"); // quinta à noite (já é sexta em UTC)
  });
  it("de sexta a domingo: sexta seguinte", () => {
    expect(diaDoSaque(sp("2027-01-08T00:30:00"))).toBe("2027-01-15");
    expect(diaDoSaque(sp("2027-01-09T15:00:00"))).toBe("2027-01-15");
    expect(diaDoSaque(sp("2027-01-10T15:00:00"))).toBe("2027-01-15");
  });
  it("sexta feriado: próximo dia útil", () => {
    expect(diaDoSaque(sp("2026-12-21T10:00:00"))).toBe("2026-12-28"); // 25/12
    expect(diaDoSaque(sp("2026-12-26T10:00:00"))).toBe("2027-01-04"); // 01/01
    expect(textoDoDia("2026-12-28")).toBe("segunda, 28/12");
    expect(textoDoDia("2027-01-08")).toBe("sexta, 08/01");
  });
});
