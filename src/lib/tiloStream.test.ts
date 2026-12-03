import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "sessao_falsa" } } }) } },
}));

import { confirmarAcaoDoTilo } from "./tiloStream";

afterEach(() => vi.unstubAllGlobals());

describe("resultado das confirmações do Tilo", () => {
  it("preserva resultado incerto para os dois chats e envia somente proposta_id", async () => {
    const fetchFalso = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, incerto: true, message: "Resultado pendente." })));
    vi.stubGlobal("fetch", fetchFalso);
    const r = await confirmarAcaoDoTilo({ proposta_id: "proposta_falsa" });
    expect(r.ok).toBe(false);
    expect(r.incerto).toBe(true);
    expect(JSON.parse(fetchFalso.mock.calls[0][1].body)).toEqual({ confirmar: { proposta_id: "proposta_falsa" } });
    expect(fetchFalso).toHaveBeenCalledTimes(1);
  });

  it("não converte resultado confirmado em incerto", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, message: "Resultado confirmado." }))));
    const r = await confirmarAcaoDoTilo({ proposta_id: "proposta_falsa" });
    expect(r.ok).toBe(true);
    expect(r.incerto).toBeUndefined();
  });
});