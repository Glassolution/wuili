import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "sessao_falsa" } } }) } },
}));

import { chamarTilo, confirmarAcaoDoTilo } from "./tiloStream";

afterEach(() => vi.unstubAllGlobals());

describe("interrupção da resposta do Tilo", () => {
  it("não envia uma solicitação já interrompida", async () => {
    const fetchFalso = vi.fn();
    vi.stubGlobal("fetch", fetchFalso);
    const controle = new AbortController();
    controle.abort();
    await expect(chamarTilo({ body: {}, signal: controle.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("interrompe enquanto aguarda a resposta sem repetir o envio", async () => {
    const controle = new AbortController();
    const fetchFalso = vi.fn((_url, opcoes: RequestInit) => new Promise((_resolve, reject) => {
      opcoes.signal!.addEventListener("abort", () => reject(new DOMException("Interrompido", "AbortError")));
      controle.abort();
    }));
    vi.stubGlobal("fetch", fetchFalso);
    await expect(chamarTilo({ body: {}, signal: controle.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(fetchFalso.mock.calls[0][1].signal).toBe(controle.signal);
  });

  it("cancela o leitor e não aceita o fim de uma resposta interrompida", async () => {
    const controle = new AbortController();
    const cancelar = vi.fn();
    const stream = new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('data: {"type":"texto","delta":"Primeira parte"}\n\n')); },
      cancel: cancelar,
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(stream, { headers: { "content-type": "text/event-stream" } })));
    const atualizar = vi.fn(() => controle.abort());
    await expect(chamarTilo({ body: {}, signal: controle.signal, aoAtualizar: atualizar })).rejects.toMatchObject({ name: "AbortError" });
    expect(atualizar).toHaveBeenCalledTimes(1);
    expect(cancelar).toHaveBeenCalledTimes(1);
  });

  it("não devolve JSON tardio após a interrupção", async () => {
    const controle = new AbortController();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      headers: new Headers(), ok: true,
      json: async () => { controle.abort(); return { message: "Resposta tardia" }; },
    }));
    await expect(chamarTilo({ body: {}, signal: controle.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});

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