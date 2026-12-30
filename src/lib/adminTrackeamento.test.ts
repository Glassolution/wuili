import { describe, expect, it, vi } from "vitest";
import { canalDaConta, nomeDaCampanha, resumirEnvios, resumirOrigens, textoDoErro, type ContaNova } from "@/lib/adminTrackeamento";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const conta = (user_id: string, dados: Partial<ContaNova> = {}): ContaNova => ({
  user_id, utm_source: null, utm_medium: null, utm_campaign: null, ttclid: null, meta_fbclid: null, ...dados,
});

describe("trackeamento: origem das contas", () => {
  it("acha o canal pela UTM e, sem ela, pelo clique no anúncio", () => {
    expect(canalDaConta(conta("1", { utm_source: "FB" }))).toBe("Meta");
    expect(canalDaConta(conta("1", { utm_source: "tiktok", meta_fbclid: "x" }))).toBe("TikTok");
    expect(canalDaConta(conta("1", { meta_fbclid: "x" }))).toBe("Meta");
    expect(canalDaConta(conta("1", { ttclid: "x" }))).toBe("TikTok");
    expect(canalDaConta(conta("1", { utm_source: "Newsletter" }))).toBe("newsletter");
    expect(canalDaConta(conta("1", { utm_source: "  " }))).toBe("Sem origem");
  });

  it("tira só o número que a Meta cola no fim do nome", () => {
    expect(nomeDaCampanha("Vendas | Dezembro|120210")).toBe("Vendas | Dezembro");
    expect(nomeDaCampanha(" ")).toBeNull();
  });

  it("soma contas, assinantes e valor sem contar a mesma pessoa duas vezes", () => {
    const r = resumirOrigens({
      contas: [
        conta("a", { utm_source: "fb", utm_campaign: "Um|1" }),
        conta("b", { utm_source: "fb", utm_campaign: "Um|1" }),
        conta("c", { utm_source: "fb", utm_campaign: "Um|2" }),
        conta("d"),
      ],
      assinaturas: [
        { user_id: "a", amount: 50 },
        { user_id: "a", amount: "97.5" },
        { user_id: "d", amount: 30 },
        { user_id: "conta-antiga", amount: 999 },
      ],
    });
    expect(r).toMatchObject({ contas: 4, comOrigem: 3, assinantes: 2, valor: 127.5 });
    expect(r.canais[0]).toMatchObject({ nome: "Meta", contas: 3, assinantes: 1, valor: 97.5 });
    // campanhas diferentes com o mesmo nome não se misturam
    expect(r.campanhas.map((c) => [c.nome, c.contas])).toEqual([["Um", 2], ["Um", 1]]);
  });
});

describe("trackeamento: envios dos pixels", () => {
  const meta = (event_id: string, status: string, extra = {}) => ({
    event_id, status, response_status: null, response_body: null, created_at: "2026-12-30T10:00:00Z", sent_at: null, ...extra,
  });

  it("separa os dois pixels da Meta, ignora testes e mostra falhas", () => {
    const [um, dois, tiktok] = resumirEnvios({
      meta: [
        meta("purchase_1", "sent", { sent_at: "2026-12-30T10:00:00Z" }),
        meta("purchase_2", "sent", { sent_at: "2026-12-30T12:00:00Z" }),
        meta("purchase_3", "test"),
        meta("purchase_1:bm2", "failed", { response_status: 400, response_body: '{"error":{"message":"Token expirou"}}' }),
      ],
      tiktok: [
        { event_name: "CompletePayment", status: "sent", last_error: null, test_mode: true, created_at: "", sent_at: null },
      ],
    });
    expect(um).toMatchObject({ enviados: 2, falhas: 0, situacao: "ok", ultimo: "2026-12-30T12:00:00Z" });
    expect(dois).toMatchObject({ enviados: 0, falhas: 1, situacao: "falhas", erros: [{ texto: "Token expirou (código 400)", vezes: 1 }] });
    expect(tiktok).toMatchObject({ enviados: 0, situacao: "vazio" });
    expect(resumirEnvios({ meta: [meta("p", "disabled")], tiktok: [] })[0].situacao).toBe("desligado");
  });

  it("traduz o retorno em uma frase", () => {
    expect(textoDoErro("missing_token")).toBe("Falta o token de acesso no servidor");
    expect(textoDoErro('[401] {"code":40105,"message":"Access token is invalid"}')).toBe("Access token is invalid (código 401)");
    expect(textoDoErro(null, 500)).toBe("Recusado (código 500)");
    expect(textoDoErro(null)).toBe("Falhou sem explicação");
  });
});
