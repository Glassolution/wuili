import { describe, expect, it } from "vitest";
import { accountEvidence, publicationEvidence } from "../../supabase/functions/_shared/supportMlEvidence";

describe("evidência do suporte Mercado Livre", () => {
  it("not_accepted não prova envio desativado nem bloqueia conta autorizada", () => {
    const result = accountEvidence({ status: { list: { allow: true }, sell: { allow: true }, mercadoenvios: "not_accepted" } }, {});
    expect(result.pode_publicar).toBe(true);
    expect(result.mercado_envios_ativo).toBeNull();
    expect(result.bloqueios).toEqual([]);
  });
  it("ausência ou outro valor de envios não prova ativação", () => {
    for (const mercadoenvios of [undefined, "accepted"]) {
      expect(accountEvidence({ status: { mercadoenvios } }, {}).mercado_envios_ativo).toBeNull();
    }
  });
  it("campos omitidos não inventam celular ou endereço pendentes", () => {
    expect(accountEvidence({}, {}).bloqueios).toEqual([]);
    expect(accountEvidence({}, {})).not.toHaveProperty("dados_faltando_no_cadastro");
  });
  it("pendência explícita de celular continua sendo informada", () => {
    expect(accountEvidence({ status: { list: { codes: ["phone_pending"] } } }, {
      phone_pending: "celular pendente",
    }).bloqueios).toEqual(["celular pendente"]);
  });
  it("pausa registrada por estoque não vira problema de envios", () => {
    const [result] = publicationEvidence([{ ml_item_id: "MLB8162775874", title: "Mini Violão Rosa", status: "paused", paused_reason: "velo_out_of_stock", updated_at: "2026-12-16" }]);
    expect(result.motivo_registrado).toBe("A Velo registrou pausa por falta de estoque na fornecedora.");
    expect(result.fonte).toContain("não é o estado atual");
  });
  it("motivo ausente ou desconhecido não é deduzido", () => {
    for (const paused_reason of [null, "unknown"]) {
      expect(publicationEvidence([{ ml_item_id: "MLB1", title: "Produto", status: "paused", paused_reason, updated_at: null }])[0].motivo_registrado).toBeNull();
    }
    expect(publicationEvidence([{ ml_item_id: "MLB1", title: "Produto", status: "active", paused_reason: "velo_out_of_stock", updated_at: null }])).toEqual([]);
  });
});