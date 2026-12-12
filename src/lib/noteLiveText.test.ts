import { describe, expect, it } from "vitest";
import { applySplice, diffSplice, shiftCaret } from "./noteLiveText";

const send = (prev: string, next: string) => {
  const op = diffSplice(prev, next);
  if (!op) throw new Error("sem mudança");
  return op;
};

describe("escrita ao vivo nas notas", () => {
  it("descreve inserção, troca e remoção", () => {
    expect(send("ola mundo", "ola grande mundo")).toMatchObject({ pos: 4, del: "", ins: "grande " });
    expect(send("ola mundo", "ola gente")).toMatchObject({ pos: 4, del: "mundo", ins: "gente" });
    expect(send("ola mundo", "ola")).toMatchObject({ pos: 3, del: " mundo", ins: "" });
    expect(diffSplice("igual", "igual")).toBeNull();
  });

  it("aplica no mesmo texto e chega igual", () => {
    const prev = "Reunião com fornecedor\nPauta: preços";
    const next = "Reunião com o fornecedor\nPauta: preços e prazos";
    let text = prev;
    let current = prev;
    for (const step of ["Reunião com o fornecedor\nPauta: preços", next]) {
      text = applySplice(text, send(current, step))!.text;
      current = step;
    }
    expect(text).toBe(next);
  });

  it("acha o lugar mesmo com o texto do outro deslocado", () => {
    const base = "Primeira linha.\nSegunda linha com detalhes.";
    // o sócio escreve no fim; você já tinha escrito no começo
    const op = send(base, `${base} Fim.`);
    const mine = `Oi! ${base}`;
    expect(applySplice(mine, op)!.text).toBe(`Oi! ${base} Fim.`);
    // e o contrário: ele escreve no começo, você no fim
    const op2 = send(base, `Título\n${base}`);
    expect(applySplice(`${base} Fim.`, op2)!.text).toBe(`Título\n${base} Fim.`);
  });

  it("não aplica quando o trecho apagado já sumiu", () => {
    const op = send("abc def ghi", "abc ghi");
    expect(applySplice("xyz", op)).toBeNull();
  });

  it("move o cursor junto", () => {
    const change = { at: 4, removed: 0, inserted: 7 };
    expect(shiftCaret(2, change)).toBe(2);
    expect(shiftCaret(10, change)).toBe(17);
    expect(shiftCaret(6, { at: 4, removed: 5, inserted: 1 })).toBe(5);
  });
});
