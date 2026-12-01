import { describe, expect, it } from "vitest";
import { luzDaFaixa, tomDoLadoDoTexto } from "./tomDaFoto";

/** Imagem 10×4: metade esquerda com uma luz, metade direita com outra. */
function metades(esquerda: number, direita: number) {
  const px = new Uint8ClampedArray(10 * 4 * 4);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 10; x++) {
      const v = x < 5 ? esquerda : direita;
      px.set([v, v, v, 255], (y * 10 + x) * 4);
    }
  return px;
}

describe("tom da foto no lado do texto", () => {
  it("mede a luz de uma faixa", () => {
    expect(luzDaFaixa(metades(0, 255), 10, 4, 0, 0.5)).toBe(0);
    expect(Math.round(luzDaFaixa(metades(0, 255), 10, 4, 0.5, 1))).toBe(255);
  });

  it("pessoa à direita: o texto fica na esquerda", () => {
    expect(tomDoLadoDoTexto(metades(240, 30), 10, 4, false)).toBe("clara");
    expect(tomDoLadoDoTexto(metades(40, 240), 10, 4, false)).toBe("escura");
  });

  it("pessoa à esquerda: o texto fica na direita", () => {
    expect(tomDoLadoDoTexto(metades(30, 240), 10, 4, true)).toBe("clara");
  });
});
