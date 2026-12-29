import { describe, expect, it } from "vitest";
import { lerAvaliacoes, lerFila, type LinhaLida } from "./avaliacoesMl";

const corpo = (niveis: number[], ids: number[] = []) => ({
  paging: { total: niveis.reduce((a, b) => a + b, 0) }, rating_average: 4.9,
  rating_levels: { one_star: niveis[0], two_star: niveis[1], three_star: niveis[2], four_star: niveis[3], five_star: niveis[4] },
  reviews: ids.map((id) => ({ id })),
});

describe("leitura das avaliações", () => {
  it("média pela distribuição, não pela arredondada", () => {
    expect(lerAvaliacoes(corpo([1, 0, 0, 0, 3]))).toMatchObject({ total: 4, media: 4 });
  });
  it("sem distribuição usa a média e o total do ML", () => {
    expect(lerAvaliacoes({ paging: { total: 12 }, rating_average: 4.6, reviews: [] })).toMatchObject({ total: 12, media: 4.6 });
  });
  it("zero avaliações é zero; formato estranho não vira número", () => {
    expect(lerAvaliacoes(corpo([0, 0, 0, 0, 0]))).toEqual({ total: 0, media: null, digital: null });
    for (const x of [null, [], {}, "x", { paging: { total: 9 } }, { paging: { total: 9 }, rating_average: 0 }, { paging: { total: -1 } }]) expect(lerAvaliacoes(x)).toBeNull();
  });
  it("mesmas avaliações = mesma digital, em qualquer ordem; avaliações diferentes, não", () => {
    const d = (n: number[], ids: number[]) => lerAvaliacoes(corpo(n, ids))!.digital;
    expect(d([0, 0, 0, 0, 2], [7, 9])).toBe(d([0, 0, 0, 0, 2], [9, 7]));
    expect(d([0, 0, 0, 0, 1], [7])).not.toBe(d([0, 0, 0, 0, 1], [8]));
    // Conjunto grande: só vieram algumas, a distribuição identifica.
    expect(d([1, 0, 2, 5, 30], [1, 2])).toBe(d([1, 0, 2, 5, 30], [3, 4]));
  });
});

describe("fila", () => {
  const rodar = async (respostas: Record<string, { status: number; corpo?: unknown }>, fila: Array<[string, string]>, extra: Partial<Parameters<typeof lerFila>[1]> = {}) => {
    const salvos: LinhaLida[] = [], pedidos: string[] = [];
    const r = await lerFila(fila.map(([ml_item_id, user_id]) => ({ ml_item_id, user_id })), {
      token: (u) => (u === "sem" ? null : `t-${u}`),
      buscar: async (url) => { const id = /item\/(MLB\d+)/.exec(url)![1]; pedidos.push(id); return { status: respostas[id].status, corpo: respostas[id].corpo ?? null }; },
      salvar: async (l) => { salvos.push(l); }, agora: () => 1000, prazo: 9999, ...extra,
    });
    return { r, salvos, pedidos };
  };
  it("lê, grava e segue depois de uma falha, sem apagar a leitura anterior", async () => {
    const { r, salvos } = await rodar({ MLB1: { status: 200, corpo: corpo([0, 0, 0, 0, 6]) }, MLB2: { status: 404 }, MLB3: { status: 200, corpo: {} } }, [["MLB1", "a"], ["MLB2", "a"], ["MLB3", "a"]]);
    expect(r).toMatchObject({ lidos: 1, com_avaliacao: 1, sem_leitura: 2, parou: null });
    expect(salvos[0]).toMatchObject({ total: 6, media: 5, erro: null });
    expect(salvos[1]).toEqual({ ml_item_id: "MLB2", verificado_em: new Date(1000).toISOString(), erro: "http_404" });
    expect(salvos[2]).not.toHaveProperty("total");
  });
  it("429 para na hora e não marca o anúncio", async () => {
    const { r, salvos, pedidos } = await rodar({ MLB1: { status: 429 }, MLB2: { status: 200 } }, [["MLB1", "a"], ["MLB2", "a"]]);
    expect([r.parou, salvos.length, pedidos]).toEqual(["limite_ml", 0, ["MLB1"]]);
  });
  it("401 não insiste com o mesmo vendedor; sem token nem chama", async () => {
    const { salvos, pedidos } = await rodar({ MLB1: { status: 401 }, MLB3: { status: 200, corpo: corpo([0, 0, 0, 0, 0]) } }, [["MLB1", "a"], ["MLB2", "a"], ["MLB3", "b"], ["MLB4", "sem"]]);
    expect(pedidos).toEqual(["MLB1", "MLB3"]);
    expect(salvos).toHaveLength(4);
  });
  it("tudo recusado: para em 10; acabou o tempo: para antes de chamar", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `MLB${i}`);
    const { r, pedidos } = await rodar(Object.fromEntries(ids.map((i) => [i, { status: 403 }])), ids.map((i) => [i, "a"]));
    expect([r.parou, pedidos.length]).toEqual(["sem_permissao", 10]);
    expect((await rodar({}, [["MLB1", "a"]], { prazo: 1000 })).r.parou).toBe("prazo");
  });
});
