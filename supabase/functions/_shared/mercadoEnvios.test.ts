import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { anuncioSemMercadoEnvios, emailSemMercadoEnvios, PASSOS_MERCADO_ENVIOS, rotaDoAviso } from "./mercadoEnvios";
import { SUPPORT_ML_EVIDENCE_PROMPT } from "./supportMlEvidence";
import { resolveAtlasFaq } from "./atlas-faq";
import { decidirPausaRecusada } from "./pausaRecusada";
import { ehVariacaoDeFaixa, semFaixas } from "./c7Link";

describe("Mercado Envios", () => {
  it("reconhece entrega a combinar; Correios e Full são Mercado Envios", () => {
    expect(anuncioSemMercadoEnvios({ mode: "not_specified" })).toBe(true);
    expect(anuncioSemMercadoEnvios({ logistic_type: "not_specified" })).toBe(true);
    expect(anuncioSemMercadoEnvios({ mode: "me2", logistic_type: "drop_off" })).toBe(false);
    expect(anuncioSemMercadoEnvios({})).toBe(false);
  });
  it("e-mail leva todos os passos e não deixa o título virar HTML", () => {
    const html = emailSemMercadoEnvios('<b>Kit "x"', "MLB1", "https://velo.test");
    for (const p of PASSOS_MERCADO_ENVIOS) expect(html).toContain(p);
    expect(html).not.toContain("<b>Kit");
    expect(html).toContain(`https://velo.test${rotaDoAviso("MLB1")}`);
  });
  it("suporte e Tilo dizem o mesmo caminho", () => {
    expect(SUPPORT_ML_EVIDENCE_PROMPT).toContain("Preferências de venda › Formas de entrega");
    for (const p of ["meu anúncio está com entrega a combinar", "como ativo o mercado envios?"]) {
      expect(resolveAtlasFaq(p)?.id).toBe("entrega_a_combinar");
    }
  });
});

describe("Mercado Livre recusou a pausa", () => {
  it("acerta o status, zera a quantidade ou avisa", () => {
    expect(decidirPausaRecusada({ http: 404 })).toEqual({ tipo: "acertar_status", status: "closed" });
    expect(decidirPausaRecusada({ http: 200, status: "under_review" })).toEqual({ tipo: "acertar_status", status: "under_review" });
    expect(decidirPausaRecusada({ http: 200, status: "active" })).toEqual({ tipo: "zerar", corpo: { available_quantity: 0 } });
    expect(decidirPausaRecusada({ http: 200, status: "active", variacoes: [7] })).toEqual({ tipo: "zerar", corpo: { variations: [{ id: 7, available_quantity: 0 }] } });
    expect(decidirPausaRecusada({ http: 403 })).toEqual({ tipo: "avisar" });
  });
});

describe("tabela de preço da C7", () => {
  it("reconhece as faixas e poupa cor, tamanho e modelo", () => {
    for (const v of ["Atacado", "DROPSHIPPING", "Grupo Vip", "VIP", "Varejo", "Preço de Atacado", "Revenda"]) expect(ehVariacaoDeFaixa("Modelo", v)).toBe(true);
    expect(ehVariacaoDeFaixa("Compra", "35")).toBe(true);
    for (const v of ["Azul", "VIP Gold", "Drop Azul", "35"]) expect(ehVariacaoDeFaixa("Modelo", v)).toBe(false);
    expect(semFaixas([{ name: "Compra", value: "Atacado" }, { name: "Cor", value: "Azul" }])).toEqual([{ name: "Cor", value: "Azul" }]);
  });
  it("a migration usa a mesma lista do código", () => {
    const sql = readFileSync("drizzle/migrations/0121_medidas_faixas_estoque_e_mercado_envios.sql", "utf8");
    const ts = readFileSync("supabase/functions/_shared/c7Link.ts", "utf8");
    const regex = /VALOR_DE_FAIXA = \/(.+)\/;/.exec(ts)![1];
    expect(sql).toContain(`'${regex}'`);
  });
});
