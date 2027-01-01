import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lerCorpos } from "./mlAnunciosEmLote";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
// Cada teste usa o módulo do zero: ele lembra se o filtro de campos funciona.
const carregar = async () => { vi.resetModules(); return (await import("./mlAnunciosEmLote")).lerAnunciosEmLote; };
const idsDe = (url: string) => new URL(url).searchParams.get("ids")!.split(",");
let erro: ReturnType<typeof vi.spyOn>;
beforeEach(() => { erro = vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("formatos da resposta", () => {
  const corpo = { id: "MLB1", status: "active" };
  it("com filtro ({ body }), sem filtro ({ id, status_code, body }) e antigo ({ code, body })", () => {
    for (const linha of [{ body: corpo }, { id: "MLB1", status_code: 200, body: corpo }, { code: 200, body: corpo }]) {
      expect(lerCorpos(["MLB1"], [linha]).get("MLB1")).toEqual(corpo);
    }
  });
  it("item não encontrado fica de fora e não desloca os outros", () => {
    const m = lerCorpos(["A", "B", "C"], [{}, { id: "B", status_code: 404, body: { message: "x" } }, { body: { id: "C", status: "active" } }, null]);
    expect([...m.keys()]).toEqual(["C"]);
  });
  it("não confia na posição nem em anúncio que não foi pedido", () => {
    expect([...lerCorpos(["A", "B"], [{ body: { id: "B" } }, { body: { id: "A" } }, { body: { id: "Z" } }, { body: { status: "closed" } }]).keys()]).toEqual(["B", "A"]);
    expect(lerCorpos(["A"], { error: "x" }).size).toBe(0);
  });
  it("código de erro com corpo não vale como leitura", () => {
    expect(lerCorpos(["A"], [{ status_code: 403, body: { id: "A", status: "closed" } }]).size).toBe(0);
  });
});

describe("chamada", () => {
  it("divide em lotes de 20, usa o endereço novo e o prefixo body.", async () => {
    const ler = await carregar(); const urls: string[] = [];
    const ids = Array.from({ length: 50 }, (_, i) => `MLB${i}`);
    const r = await ler({ ids, token: "t", campos: ["status"], origem: "x", buscar: async (u) => { urls.push(u); return json(idsDe(u).map((id) => ({ body: { id, status: "active" } }))); } });
    expect(urls.map((u) => idsDe(u).length)).toEqual([20, 20, 10]);
    expect(urls[0]).toContain("https://api.mercadolibre.com/items/bulk?ids=");
    expect(urls[0]).toContain("&attributes=body.id,body.status");
    expect(r.anuncios.size).toBe(50);
  });
  it("410 vai para o log com o código e nenhum anúncio é dado como lido", async () => {
    const ler = await carregar();
    const r = await ler({ ids: ["A"], token: "t", campos: ["status"], origem: "teste", buscar: async () => new Response("Gone", { status: 410 }) });
    expect(r).toEqual({ anuncios: new Map(), falhasHttp: [410] });
    expect(String(erro.mock.calls[0][0])).toContain("HTTP 410");
  });
  it("um lote que falha não derruba os outros", async () => {
    const ler = await carregar(); let n = 0;
    const ids = Array.from({ length: 30 }, (_, i) => `MLB${i}`);
    const r = await ler({ ids, token: "t", origem: "x", buscar: async (u) => { if (n++ === 0) throw new Error("rede"); return json(idsDe(u).map((id) => ({ id, status_code: 200, body: { id } }))); } });
    expect([r.anuncios.size, r.falhasHttp]).toEqual([10, [0]]);
  });
  it("filtro que não devolve nada: lê o anúncio inteiro e não repete o filtro", async () => {
    const ler = await carregar(); const urls: string[] = [];
    const buscar = async (u: string) => { urls.push(u); return json(idsDe(u).map((id) => (u.includes("attributes") ? {} : { id, status_code: 200, body: { id } }))); };
    const r = await ler({ ids: Array.from({ length: 30 }, (_, i) => `M${i}`), token: "t", campos: ["status"], origem: "x", buscar });
    expect(r.anuncios.size).toBe(30);
    expect(urls.map((u) => u.includes("attributes"))).toEqual([true, false, false]);
  });
});
