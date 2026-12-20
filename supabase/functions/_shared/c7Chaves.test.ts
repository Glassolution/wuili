import { describe, expect, it } from "vitest";
import { ehLimiteDePendentes, lerChave, lerSegredo, nomeDaChave, nomeDoSegredo, ordemDasVagas, segredosDoWebhook, vagasDeRecarga, vagasSemSegredo } from "./c7Chaves";

const env = (o: Record<string, string>) => (n: string) => o[n] ?? null;

describe("rodízio de chaves de recarga", () => {
  it("extras primeiro, a principal por último", () => {
    expect(vagasDeRecarga(env({ C7_API_KEY: "a", C7_API_KEY_RECARGA_3: "b", C7_API_KEY_RECARGA_2: "c" }))).toEqual([2, 3, 1]);
    expect(vagasDeRecarga(env({ C7_API_KEY: "a" }))).toEqual([1]);
    expect(vagasDeRecarga(env({}))).toEqual([]);
  });
  it("aceita C7_API_KEY_<n> (prioridade) e o antigo C7_API_KEY_RECARGA_<n>", () => {
    expect(vagasDeRecarga(env({ C7_API_KEY: "a", C7_API_KEY_2: "b", C7_API_KEY_3: "c", C7_API_KEY_4: "d", C7_API_KEY_5: "e" }))).toEqual([2, 3, 4, 5, 1]);
    const mistura = env({ C7_API_KEY_2: "curta", C7_API_KEY_RECARGA_2: "antiga", C7_API_KEY_RECARGA_3: "só-antiga", C7_WEBHOOK_SECRET_2: "s-curto", C7_WEBHOOK_SECRET_RECARGA_2: "s-antigo", C7_WEBHOOK_SECRET_RECARGA_3: "s3" });
    expect(lerChave(2, mistura)).toBe("curta");
    expect(lerChave(3, mistura)).toBe("só-antiga");
    expect(lerSegredo(2, mistura)).toBe("s-curto");
    expect(lerSegredo(3, mistura)).toBe("s3");
    expect(lerChave(4, mistura)).toBeNull();
    expect(nomeDaChave(2)).toBe("C7_API_KEY_2");
    expect(nomeDoSegredo(5)).toBe("C7_WEBHOOK_SECRET_5");
  });
  it("segredos no formato curto", () => {
    const e = env({ C7_API_KEY: "a", C7_WEBHOOK_SECRET: "s1", C7_API_KEY_2: "b", C7_WEBHOOK_SECRET_2: "s2", C7_API_KEY_3: "c" });
    expect(segredosDoWebhook(e)).toEqual(["s1", "s2"]);
    expect(vagasSemSegredo(e)).toEqual([3]);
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
