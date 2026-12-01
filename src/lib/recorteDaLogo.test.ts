import { describe, expect, it } from "vitest";
import { aparar, ehLetreiro, fundoDaBorda, inverterNoTopo, recortarLogo, tomDaLogo } from "./recorteDaLogo";

type Cor = [number, number, number, number];
const BRANCO: Cor = [255, 255, 255, 255];
const PRETO: Cor = [10, 10, 10, 255];
const VERMELHO: Cor = [220, 30, 40, 255];
const NADA: Cor = [0, 0, 0, 0];

/** Imagem w×h preenchida por `pintar(x, y)`. */
function imagem(w: number, h: number, pintar: (x: number, y: number) => Cor) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(pintar(x, y), (y * w + x) * 4);
  return { px, w, h };
}
const alfa = (img: { px: Uint8ClampedArray; w: number }, x: number, y: number) => img.px[(y * img.w + x) * 4 + 3];

describe("recorte da logo", () => {
  it("apaga o quadrado branco e corta a sobra", () => {
    // Fundo branco 40×40, desenho preto 10×20 no meio.
    const img = imagem(40, 40, (x, y) => (x >= 15 && x < 25 && y >= 10 && y < 30 ? PRETO : BRANCO));
    const r = recortarLogo(img);
    expect(r.recortou).toBe(true);
    expect([r.w, r.h]).toEqual([10, 20]);
    expect(r.tom).toBe("escura");
    expect(alfa(r, 5, 10)).toBe(255);
  });

  it("mantém o branco de dentro do desenho (não encosta na borda)", () => {
    // Anel preto com miolo branco, sobre fundo branco.
    const img = imagem(30, 30, (x, y) => {
      const dentro = x >= 5 && x < 25 && y >= 5 && y < 25;
      const miolo = x >= 10 && x < 20 && y >= 10 && y < 20;
      return miolo ? BRANCO : dentro ? PRETO : BRANCO;
    });
    const r = recortarLogo(img);
    expect([r.w, r.h]).toEqual([20, 20]);
    expect(alfa(r, 10, 10)).toBe(255); // miolo branco continua
    expect(alfa(r, 0, 0)).toBe(255);
  });

  it("tira as duas camadas do ícone de app: fundo transparente e quadrado branco", () => {
    const img = imagem(40, 40, (x, y) => {
      if (x < 4 || y < 4 || x >= 36 || y >= 36) return NADA;
      return x >= 15 && x < 25 && y >= 15 && y < 25 ? PRETO : BRANCO;
    });
    const r = recortarLogo(img);
    expect([r.w, r.h]).toEqual([10, 10]);
  });

  it("não apaga fundo colorido (faz parte da marca)", () => {
    const img = imagem(20, 20, (x, y) => (x >= 5 && x < 15 && y >= 5 && y < 15 ? BRANCO : VERMELHO));
    expect(fundoDaBorda(img)).toBeNull();
    const r = recortarLogo(img);
    expect(r.recortou).toBe(false);
    expect([r.w, r.h]).toEqual([20, 20]);
  });

  it("não mexe em foto (borda que não é lisa)", () => {
    const img = imagem(20, 20, (x, y) => [(x * 37 + y * 11) % 256, (x * 13) % 256, (y * 29) % 256, 255]);
    expect(recortarLogo(img).recortou).toBe(false);
  });

  it("logo já recortada passa igual", () => {
    const img = imagem(12, 6, () => PRETO);
    const r = recortarLogo(img);
    expect(r.recortou).toBe(false);
    expect(Array.from(r.px)).toEqual(Array.from(img.px));
  });

  it("apara a sobra transparente", () => {
    const img = imagem(10, 10, (x, y) => (x === 3 && y >= 2 && y <= 6 ? PRETO : NADA));
    const r = aparar(img);
    expect([r.w, r.h]).toEqual([1, 5]);
  });

  it("tom e inversão no topo", () => {
    expect(tomDaLogo(imagem(4, 4, () => PRETO))).toBe("escura");
    expect(tomDaLogo(imagem(4, 4, () => BRANCO))).toBe("clara");
    expect(tomDaLogo(imagem(4, 4, () => VERMELHO))).toBe("colorida");
    expect(inverterNoTopo("escura", true)).toBe(true);
    expect(inverterNoTopo("escura", false)).toBe(false);
    expect(inverterNoTopo("clara", false)).toBe(true);
    expect(inverterNoTopo("colorida", true)).toBe(false);
  });

  it("logo larga é letreiro (já traz o nome)", () => {
    expect(ehLetreiro(3)).toBe(true);
    expect(ehLetreiro(1)).toBe(false);
  });
});
