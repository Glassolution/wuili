import { describe, expect, it } from "vitest";
import { ehLimiteDePendentes, ordemDasVagas, segredosDoWebhook, vagasDeRecarga, vagasSemSegredo } from "./c7Chaves";

const env = (o: Record<string, string>) => (n: string) => o[n] ?? null;

describe("rodízio de chaves de recarga", () => {
  it("extras primeiro, a principal por último", () => {
    expect(vagasDeRecarga(env({ C7_API_KEY: "a", C7_API_KEY_RECARGA_3: "b", C7_API_KEY_RECARGA_2: "c" }))).toEqual([2, 3, 1]);
    expect(vagasDeRecarga(env({ C7_API_KEY: "a" }))).toEqual([1]);
    expect(vagasDeRecarga(env({}))).toEqual([]);
  });
  it("pula vaga cheia e prefere a mais vazia", () => {
    expect(ordemDasVagas([2, 3, 4, 1], { 2: 5, 3: 2, 4: 1, 1: 0 })).toEqual([4, 3, 1]);
    expect(ordemDasVagas([2, 3, 1], { 2: 3, 3: 3 })).toEqual([2, 3, 1]);
    expect(ordemDasVagas([2, 1], { 2: 5, 1: 5 })).toEqual([]);
  });
  it("segredos do webhook: principal e extras com chave", () => {
    const e = env({ C7_API_KEY: "a", C7_WEBHOOK_SECRET: "s1", C7_API_KEY_RECARGA_2: "b", C7_WEBHOOK_SECRET_RECARGA_2: "s2", C7_WEBHOOK_SECRET_RECARGA_3: "órfão", C7_API_KEY_RECARGA_4: "d" });
    expect(segredosDoWebhook(e)).toEqual(["s1", "s2"]);
    expect(vagasSemSegredo(e)).toEqual([4]);
  });
  it("reconhece o limite de PIX pendentes", () => {
    expect(ehLimiteDePendentes(429, {})).toBe(true);
    expect(ehLimiteDePendentes(422, { codigo: "limite_excedido" })).toBe(true);
    expect(ehLimiteDePendentes(400, { mensagem: "Limite de 5 recargas pendentes" })).toBe(true);
    expect(ehLimiteDePendentes(400, { codigo: "parametro_invalido", mensagem: "valor" })).toBe(false);
  });
});
