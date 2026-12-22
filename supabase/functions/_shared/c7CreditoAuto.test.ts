import { describe, expect, it } from "vitest";
import { escolherCreditos } from "./c7CreditoAuto";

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
