import { describe, expect, it, vi } from "vitest";

const consulta = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  gt: vi.fn().mockReturnThis(),
  in: vi.fn(),
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: vi.fn(() => consulta) },
  withFreshSupabaseSession: vi.fn(async (operacao: () => unknown) => operacao()),
}));

import { pedidoDoBriefing, produtosParaALoja, type BriefingDaLoja } from "./briefingDaLoja";

describe("produtos escolhidos para criar a loja", () => {
  it("entrega exatamente os três IDs escolhidos, na ordem marcada", async () => {
    const linhas = [
      { id: "prod-1", title: "Fone A", images: [], suggested_price: 50, category: "Fones de Ouvido" },
      { id: "prod-3", title: "Caixa C", images: [], suggested_price: 70, category: "Caixas de Som" },
      { id: "prod-2", title: "Fone B", images: [], suggested_price: 60, category: "Fones de Ouvido" },
    ];
    consulta.in.mockResolvedValue({ data: linhas, error: null });
    const briefing = {
      tipo: "fisico",
      ideia: "quero criar uma loja de produtos eletronicos",
      nicho: "eletronicos",
      termos: ["eletronico"],
      categorias: ["Fones de Ouvido"],
      produtos: "catalogo",
      produtosEscolhidos: ["prod-2", "prod-3", "prod-1"],
      etapa: "resumo",
    } satisfies BriefingDaLoja;

    const produtos = await produtosParaALoja(briefing, 8);
    const pedido = pedidoDoBriefing(briefing, null);

    expect(consulta.in).toHaveBeenCalledWith("id", ["prod-2", "prod-3", "prod-1"]);
    expect(produtos.map((p) => p.id)).toEqual(["prod-2", "prod-3", "prod-1"]);
    expect(produtos).toHaveLength(3);
    expect(pedido.briefing.produtosEscolhidos).toEqual(["prod-2", "prod-3", "prod-1"]);
  });
});
