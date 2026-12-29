import { describe, expect, it } from "vitest";
import { avisoDaSituacao, avisoEncerrada, emailDoAviso, MOTIVO_ASSINATURA, pausarAnuncios, proximaTentativa, type DepsPausa } from "./assinaturaFim";
import { avisoPrecoRecusado, mlRecusouOPreco, precoSugerido, recusaRecente } from "./precoRecusado";
import { vendedoresComPlano, vendedorTemPlano } from "./planoDoVendedor";

const AGORA = Date.parse("2026-12-28T15:00:00Z");

function cenario(statusMl: Record<string, string>, extra: Partial<DepsPausa> = {}) {
  const pausados: string[] = [];
  const gravados: Record<string, Record<string, unknown>> = {};
  const ordem: string[] = [];
  const deps: DepsPausa = {
    listar: async () => Object.keys(statusMl).map((k) => ({ id: "p" + k, ml_item_id: k })),
    temPlano: async () => false,
    statusNoMl: async (ids) => new Map(ids.filter((i) => statusMl[i]).map((i) => [i, statusMl[i]])),
    pausarNoMl: async (id) => { ordem.push("ml:" + id); pausados.push(id); return true; },
    gravar: async (id, c) => { ordem.push("db:" + id); gravados[id] = { ...gravados[id], ...c }; },
    agora: () => 0, prazo: 1, ...extra,
  };
  return { deps, pausados, gravados, ordem };
}

describe("pausar anúncios no fim do plano", () => {
  it("pausa só o que está no ar e guarda o motivo próprio antes de falar com o ML", async () => {
    const c = cenario({ A: "active", B: "paused", C: "closed" });
    expect(await pausarAnuncios(c.deps)).toEqual({ pausados: 1, recusados: 0, fim: "tudo" });
    expect(c.pausados).toEqual(["A"]);
    expect(c.ordem.slice(0, 2)).toEqual(["db:pA", "ml:A"]);
    expect(c.gravados.pA).toEqual({ status: "paused", paused_reason: MOTIVO_ASSINATURA });
    // Pausado pela própria pessoa ou já encerrado: sem o nosso motivo, não volta sozinho.
    expect(c.gravados.pB).toEqual({ status: "paused" });
    expect(c.gravados.pC).toEqual({ status: "closed" });
  });
  it("nunca pausa quem tem plano ativo", async () => {
    const c = cenario({ A: "active" }, { temPlano: async () => true });
    expect((await pausarAnuncios(c.deps)).fim).toBe("tem_plano");
    expect(c.pausados).toEqual([]);
    expect(c.gravados).toEqual({});
  });
  it("para no bloco seguinte se a pessoa pagar no meio do caminho", async () => {
    let n = 0;
    const c = cenario(Object.fromEntries(Array.from({ length: 45 }, (_, i) => ["I" + i, "active"])), { temPlano: async () => ++n > 1 });
    expect(await pausarAnuncios(c.deps)).toEqual({ pausados: 20, recusados: 0, fim: "tem_plano" });
  });
  it("se não der para saber o plano ou o ML cair, não pausa nada", async () => {
    const a = cenario({ A: "active" }, { temPlano: async () => { throw new Error("banco"); } });
    await expect(pausarAnuncios(a.deps)).rejects.toThrow("banco");
    const b = cenario({ A: "active" }, { statusNoMl: async () => { throw new Error("ml"); } });
    await expect(pausarAnuncios(b.deps)).rejects.toThrow("ml");
    expect([...a.pausados, ...b.pausados]).toEqual([]);
  });
  it("recusa do ML ou tempo esgotado fica para a próxima rodada", async () => {
    const c = cenario({ A: "active" }, { pausarNoMl: async () => false });
    expect(await pausarAnuncios(c.deps)).toEqual({ pausados: 0, recusados: 1, fim: "falta" });
    expect(c.gravados.pA).toEqual({ paused_reason: null });
    expect((await pausarAnuncios(cenario({ A: "active" }, { agora: () => 2 }).deps)).fim).toBe("falta");
  });
  it("espera de 10 min a 6 h entre tentativas", () => {
    expect(proximaTentativa(0, AGORA)).toBe("2026-12-28T15:10:00.000Z");
    expect(proximaTentativa(30, AGORA)).toBe("2026-12-28T21:00:00.000Z");
  });
});

describe("quem tem plano", () => {
  const supa = (data: unknown, error: unknown = null) => ({ rpc: async () => ({ data, error }) });
  it("erro na consulta interrompe a automação", async () => {
    await expect(vendedoresComPlano(supa(null, { message: "x" }))).rejects.toThrow();
    await expect(vendedoresComPlano(supa(null))).rejects.toThrow();
    await expect(vendedorTemPlano(supa(null, { message: "x" }), "u")).rejects.toThrow();
    expect((await vendedoresComPlano(supa(["u"]))).has("u")).toBe(true);
  });
});

describe("avisos", () => {
  const s = (situacao: "ativo" | "tolerancia" | "encerrada", termina_em: string | null, motivo = "cancelou") => avisoDaSituacao({ user_id: "u", situacao, termina_em, motivo }, AGORA);
  it("3 dias antes, com o texto pedido e a data de São Paulo", () => {
    // 02:00 UTC do dia 31 ainda é dia 30 em São Paulo.
    expect(s("ativo", "2026-12-31T02:00:00Z")).toMatchObject({ tipo: "fim_3_dias", referencia: "2026-12-30", message: "Sua assinatura termina dia 30/12. Depois disso seus anúncios serão pausados no Mercado Livre." });
    expect(s("ativo", "2027-01-05T02:00:00Z")).toBeNull();
    expect(s("ativo", null)).toBeNull();
    expect(s("ativo", "2026-12-27T15:00:00Z")?.message).toContain("terminou dia 27/12");
  });
  it("pagamento que falhou: 3 dias para regularizar", () => {
    const a = s("tolerancia", "2026-12-31T15:00:00Z", "pagamento_falhou");
    expect(a?.tipo).toBe("pagamento_falhou");
    expect(a?.message).toContain("3 dias para regularizar, até 31/12");
  });
  it("e-mail leva o texto e o link dos planos", () => {
    const html = emailDoAviso(avisoEncerrada("2026-12-28", 1), "https://velo.test");
    expect(html).toContain("Pausamos 1 anúncio no Mercado Livre; nenhum foi apagado.");
    expect(html).toContain("https://velo.test/dashboard/planos");
  });
});

describe("preço recusado", () => {
  it("só recusa de verdade vira aviso", () => {
    expect(mlRecusouOPreco("HTTP 400 [price.invalid]")).toBe(true);
    for (const e of ["HTTP 401", "HTTP 403", "HTTP 429", "HTTP 500", "timeout", undefined]) expect(mlRecusouOPreco(e)).toBe(false);
  });
  it("não insiste com o mesmo custo por 24 h", () => {
    const p = { preco_recusado_em: "2026-12-28T14:00:00Z", preco_recusado_custo: 35 };
    expect(recusaRecente(p, 35, AGORA)).toBe(true);
    expect(recusaRecente(p, 40, AGORA)).toBe(false);
    expect(recusaRecente(p, 35, AGORA + 24 * 3600_000)).toBe(false);
    expect(recusaRecente({}, 35, AGORA)).toBe(false);
  });
  it("aviso traz custo novo e preço sugerido, com o anúncio no ar", () => {
    const sugerido = precoSugerido(50, 20, 30);
    expect(sugerido).toBe(75);
    const a = avisoPrecoRecusado({ userId: "u", pubId: "p", produto: "Copo", custoAntigo: 20, custoNovo: 30, preco: 50, sugerido });
    expect(a.message).toContain("R$ 30,00");
    expect(a.message).toContain("continua no ar por R$ 50,00");
    expect(a.message).toContain("R$ 75,00");
    expect(a.action_url).toBe("/dashboard/publicacoes/p");
  });
});
