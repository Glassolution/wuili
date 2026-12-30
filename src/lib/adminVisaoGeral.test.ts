import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { canalDeOrigem, degrauDoEixo, marcarRenovacoes, montarFunil, somarPor, taxaDeRecorrentes, variacao, type Venda } from "./adminVisaoGeral";

const venda = (cliente: string | null, at: string, amount = 50): Venda => ({ at, amount, cliente, userId: cliente, plano: "pro", anual: false });

describe("adminVisaoGeral", () => {
  it("separa primeira compra de renovação, em qualquer ordem", () => {
    const marcadas = marcarRenovacoes([venda("a", "2026-12-10T12:00:00Z"), venda("a", "2026-11-10T12:00:00Z"), venda("b", "2026-12-11T12:00:00Z")]);
    expect(marcadas.map((v) => v.nova)).toEqual([false, true, true]);
    expect(taxaDeRecorrentes(marcadas.filter((v) => v.at.startsWith("2026-12")))).toBe(0.5);
  });

  it("aviso repetido no mesmo dia não vira renovação", () => {
    const marcadas = marcarRenovacoes([venda("a", "2026-12-10T12:00:00Z"), venda("a", "2026-12-10T12:03:00Z")]);
    expect(marcadas.every((v) => v.nova)).toBe(true);
  });

  it("venda sem cliente conta como nova e fica fora da taxa", () => {
    const marcadas = marcarRenovacoes([venda(null, "2026-12-10T12:00:00Z")]);
    expect(marcadas[0].nova).toBe(true);
    expect(taxaDeRecorrentes(marcadas)).toBe(0);
  });

  it("não inventa porcentagem sem base", () => {
    expect(variacao(10, 0)).toBeNull();
    expect(variacao(50, 100)).toBe(-0.5);
  });

  it("reconhece o canal pela campanha e, na falta dela, pelo clique do anúncio", () => {
    const base = { user_id: "x", utm_source: null, signup_source: null, ttclid: null, meta_fbclid: null };
    expect(canalDeOrigem({ ...base, utm_source: "TikTok" })).toBe("TikTok");
    expect(canalDeOrigem({ ...base, utm_source: "ig" })).toBe("Instagram e Facebook");
    expect(canalDeOrigem({ ...base, meta_fbclid: "abc" })).toBe("Instagram e Facebook");
    expect(canalDeOrigem(base)).toBe("Direto");
    expect(canalDeOrigem({ ...base, utm_source: "newsletter" })).toBe("Outros");
    expect(canalDeOrigem(undefined)).toBe("Não identificado");
  });

  it("soma por rótulo do maior para o menor", () => {
    expect(somarPor([1, 2, 3], (n) => (n % 2 ? "ímpar" : "par"), (n) => n)).toEqual([
      { label: "ímpar", value: 4 },
      { label: "par", value: 2 },
    ]);
  });

  it("eixo redondo cobre o maior valor", () => {
    expect(degrauDoEixo(2850, 3)).toBe(1000);
    expect(degrauDoEixo(0, 3)).toBe(1);
    expect(degrauDoEixo(0.034, 4)).toBeCloseTo(0.01);
  });

  it("monta as quatro etapas do funil", () => {
    expect(montarFunil([{ ordem: 1, pessoas: 100 }, { ordem: 13, pessoas: 2 }]).map((e) => e.pessoas)).toEqual([100, 0, 0, 2]);
  });
});
