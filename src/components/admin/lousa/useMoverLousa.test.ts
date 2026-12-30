import { describe, expect, it } from "vitest";
import { ZOOM_MAXIMO, ZOOM_MINIMO, aproximar, prender } from "@/components/admin/lousa/useMoverLousa";

describe("movimento da lousa", () => {
  it("dá zoom sem tirar do lugar o ponto que está sob o cursor", () => {
    const antes = { x: 40, y: 100, zoom: 0.5 };
    const depois = aproximar(antes, 1.6, 300, 220);
    const noMundo = (v: typeof antes) => [(300 - v.x) / v.zoom, (220 - v.y) / v.zoom];
    expect(noMundo(depois)[0]).toBeCloseTo(noMundo(antes)[0]);
    expect(noMundo(depois)[1]).toBeCloseTo(noMundo(antes)[1]);
  });

  it("respeita os limites de zoom", () => {
    expect(aproximar({ x: 0, y: 0, zoom: 1 }, 100, 0, 0).zoom).toBe(ZOOM_MAXIMO);
    expect(aproximar({ x: 0, y: 0, zoom: 1 }, 0.0001, 0, 0).zoom).toBe(ZOOM_MINIMO);
  });

  it("não deixa as telas saírem inteiras da vista", () => {
    const tela = { largura: 1000, altura: 700 };
    const mundo = { largura: 8000, altura: 5000 };
    expect(prender({ x: 9000, y: 9000, zoom: 0.5 }, tela, mundo)).toEqual({ x: 880, y: 580, zoom: 0.5 });
    expect(prender({ x: -9000, y: -9000, zoom: 0.5 }, tela, mundo)).toEqual({ x: -3880, y: -2380, zoom: 0.5 });
    expect(prender({ x: 10, y: 20, zoom: 0.5 }, tela, mundo)).toEqual({ x: 10, y: 20, zoom: 0.5 });
  });
});
