import { describe, expect, it } from "vitest";
import { escolherCreditos, filtrarCandidatos } from "./c7CreditoAuto";

const k = (id: string, valor: number) => ({ id, valor });
describe("C7 creditou automático", () => {
  it("um crédito de mesmo valor", () => {
    expect(escolherCreditos(42.9, [k("a", 10), k("b", 42.9)]).map((x) => x.id)).toEqual(["b"]);
  });
  it("todos juntos quando a soma fecha", () => {
    expect(escolherCreditos(52.9, [k("a", 10), k("b", 42.9)]).map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("dois de mesmo valor: não adivinha", () => {
    expect(escolherCreditos(10, [k("a", 10), k("b", 10)])).toEqual([]);
  });
  it("não fecha ou não subiu: nada", () => {
    expect(escolherCreditos(30, [k("a", 10), k("b", 42.9)])).toEqual([]);
    expect(escolherCreditos(0, [k("a", 10)])).toEqual([]);
    expect(escolherCreditos(-5, [k("a", 10)])).toEqual([]);
    expect(escolherCreditos(10, [])).toEqual([]);
  });
  it("centavos sem erro de arredondamento", () => {
    expect(escolherCreditos(0.3, [k("a", 0.1), k("b", 0.2)]).length).toBe(2);
  });
});

describe("0110: a entrar e adiantados pelo colchão na mesma lista", () => {
  const credito = { destino: "vendedor", id: "k1", valor: 30 };
  const adiantado = { destino: "colchao", id: "a1", valor: 45 };
  it("valor exato do adiantado volta ao colchão", () => {
    expect(escolherCreditos(45, [credito, adiantado])).toEqual([adiantado]);
  });
  it("mesmo valor nos dois tipos: não adivinha", () => {
    expect(escolherCreditos(45, [{ ...credito, valor: 45 }, adiantado])).toEqual([]);
  });
  it("a soma dos dois fecha: os dois", () => {
    expect(escolherCreditos(75, [credito, adiantado])).toHaveLength(2);
  });
});

describe("0108: créditos de reembolso de venda também casam", () => {
  const sem = new Set(["CANCELADO", "ESTORNADO", "REEMBOLSADO"]);
  const status = new Map<string, string | null>([["c1", "CANCELADO"], ["c2", "PAGO"], ["c3", "PAGO"], ["c4", "ENVIADO"]]);
  const ks = [
    { id: "k1", compra_id: "c1", origem: "c7_cancelou", valor: 30 },
    { id: "k2", compra_id: "c2", origem: "reembolso_venda", valor: 45 },
    { id: "k3", compra_id: "c3", origem: "produto_errado", valor: 45 },
    { id: "k4", compra_id: "c4", origem: "reembolso_venda", valor: 12 },
  ];
  it("entram: C7 cancelou e reembolso de venda (sem mudar o status da C7); fica de fora o resto", () => {
    expect(filtrarCandidatos(ks, status, sem).map((k) => k.id)).toEqual(["k1", "k2", "k4"]);
  });
  it("crédito da C7 de reembolso de venda é liberado pelo valor exato", () => {
    expect(escolherCreditos(45, filtrarCandidatos(ks, status, sem)).map((k) => k.id)).toEqual(["k2"]);
  });
  it("ambiguidade continua: dois de mesmo valor = não libera", () => {
    const dois = [...ks, { id: "k5", compra_id: "c2", origem: "reembolso_venda", valor: 45 }];
    expect(escolherCreditos(45, filtrarCandidatos(dois, status, sem))).toEqual([]);
  });
});
