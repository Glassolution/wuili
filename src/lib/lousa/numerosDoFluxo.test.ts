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
    expect(numeros.landing).toEqual({ chegaram: 142, passaram: 79, sairam: 63, maiorSaida: true });
    expect(numeros.conta.maiorSaida).toBe(false);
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
