import { beforeEach, describe, expect, it, vi } from "vitest";
import { caminhosDaVelo } from "@/lib/lousa/fluxo";
import { TELAS_MEDIDAS, TELAS_OBRIGATORIAS, buscarFluxo } from "@/lib/lousa/numerosDoFluxo";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

const DE = Date.UTC(2026, 11, 24, 3);
const ATE = Date.UTC(2026, 11, 30, 19);
const tela = (id: string, chegaram: number, sairam: number) => ({ id, chegaram, sairam, passaram: chegaram - sairam, vistas: chegaram });

beforeEach(() => rpc.mockReset());

describe("números do fluxo", () => {
  it.each(["celular", "computador"] as const)("toda tela da lousa é medida, na mesma ordem (%s)", (aparelho) => {
    const ids = caminhosDaVelo({ aparelho, produtoId: "p" })[0].telas.map((t) => t.id);
    expect(ids).toEqual(TELAS_MEDIDAS);
  });

  it("pede o período e o aparelho certos e marca onde mais saem", async () => {
    rpc.mockResolvedValue({ data: { telas: [tela("landing", 142, 63), tela("email", 79, 14), tela("conta", 65, 48)] }, error: null });
    const numeros = await buscarFluxo(DE, ATE, "computador", ["landing", "email", "conta"]);
    expect(rpc).toHaveBeenCalledWith("admin_fluxo_telas", {
      p_from: "2026-12-24T03:00:00.000Z",
      p_to: "2026-12-30T19:00:00.000Z",
      p_device: "desktop",
      p_telas: ["landing", "email", "conta"],
    });
    expect(numeros.landing).toEqual({ chegaram: 142, passaram: 79, pularam: 0, sairam: 63, maiorSaida: true });
    expect(numeros.conta.maiorSaida).toBe(false);
  });

  // Números reais de 7 dias no celular (02/01/2027): [chegaram, passaram, saíram] como o banco devolve.
  const REAIS = [
    [254, 124, 130], [124, 96, 28], [96, 94, 2], [75, 73, 2], [73, 73, 0], [73, 73, 0], [41, 40, 1], [72, 72, 0], [88, 85, 3],
    [54, 50, 4], [64, 32, 32], [3, 3, 0], [3, 3, 0], [52, 25, 27], [25, 7, 18], [7, 7, 0], [7, 6, 1],
  ];
  const contar = async (linhas: number[][]) => {
    rpc.mockResolvedValue({
      data: { telas: linhas.map(([chegaram, passaram, sairam], i) => ({ id: TELAS_MEDIDAS[i], chegaram, passaram, sairam })) },
      error: null,
    });
    return buscarFluxo(DE, ATE, "celular", TELAS_MEDIDAS);
  };

  it("quem chega a uma tela é sempre quem passou da anterior", async () => {
    const numeros = await contar(REAIS);
    const emOrdem = TELAS_MEDIDAS.map((id) => numeros[id]);
    emOrdem.forEach((n, i) => {
      expect(n.chegaram).toBe(i ? emOrdem[i - 1].passaram : 254);
      expect(n.passaram + n.sairam).toBe(n.chegaram);
      // Viram a tela e passaram = o que o banco contou.
      expect(n.passaram - n.pularam).toBe(REAIS[i][1]);
      expect(n.pularam).toBeGreaterThanOrEqual(0);
    });
    expect(numeros.pagamento).toMatchObject({ chegaram: 25, passaram: 7, pularam: 0, sairam: 18 });
    expect(numeros["publicar-final"]).toMatchObject({ chegaram: 7, passaram: 6, sairam: 1 });
  });

  it("quem pulou o quiz continua na conta, sem sumir nem aparecer do nada", async () => {
    // 3 pessoas: uma respondeu tudo, uma pulou para o Início e uma pulou para o catálogo.
    const numeros = await contar([
      [3, 3, 0], [3, 3, 0], [3, 3, 0], [3, 3, 0], [1, 1, 0], [1, 1, 0], [1, 1, 0], [1, 1, 0], [2, 2, 0],
      [3, 0, 3], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
    ]);
    expect(numeros["quiz-nome"]).toMatchObject({ chegaram: 3, passaram: 3, pularam: 2, sairam: 0 });
    expect(numeros.inicio).toMatchObject({ chegaram: 3, passaram: 3, pularam: 1, sairam: 0 });
    expect(numeros.catalogo).toMatchObject({ chegaram: 3, passaram: 0, pularam: 0, sairam: 3 });
  });

  it("quem pagou e não abriu a publicação para na primeira tela depois do pagamento", async () => {
    // 5 pagaram: 2 não abriram nada, 1 parou na conexão, 2 foram direto à última e 1 delas publicou.
    const numeros = await contar([...Array.from({ length: 15 }, () => [5, 5, 0]), [1, 0, 1], [2, 1, 1]]);
    expect(numeros["publicar-conexao"]).toMatchObject({ chegaram: 5, passaram: 2, pularam: 2, sairam: 3 });
    expect(numeros["publicar-final"]).toMatchObject({ chegaram: 2, passaram: 1, pularam: 0, sairam: 1 });
  });

  it("sem ninguém no período, não aponta tela nenhuma", async () => {
    rpc.mockResolvedValue({ data: { telas: TELAS_MEDIDAS.map((id) => tela(id, 0, 0)) }, error: null });
    const numeros = await buscarFluxo(DE, ATE, "celular", TELAS_MEDIDAS);
    expect(Object.values(numeros).some((n) => n.maiorSaida)).toBe(false);
  });

  it("com a função antiga no banco, mostra só as telas que ela conhece", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Tela desconhecida: use landing, email, conta, planos ou pagamento" } });
    rpc.mockResolvedValueOnce({ data: { telas: TELAS_OBRIGATORIAS.map((id) => tela(id, 2, 0)) }, error: null });
    const numeros = await buscarFluxo(DE, ATE, "computador", TELAS_MEDIDAS);
    expect(rpc.mock.calls[1][1].p_telas).toEqual(TELAS_OBRIGATORIAS);
    expect(Object.keys(numeros)).toEqual(TELAS_OBRIGATORIAS);
  });

  it("erro ou resposta vazia vira falha, nunca zero", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: new Error("statement timeout") });
    await expect(buscarFluxo(DE, ATE, "celular", TELAS_MEDIDAS)).rejects.toThrow("statement timeout");
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(buscarFluxo(DE, ATE, "celular", TELAS_MEDIDAS)).rejects.toThrow("sem telas");
  });
});
