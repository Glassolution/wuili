import { describe, expect, it } from "vitest";
import { categoriaDoRelato, intencaoDeSuporte } from "./tiloSuporte";

describe("suporte pelo Tilo", () => {
  it.each([
    "quero falar com o suporte",
    "Suporte",
    "preciso de suporte",
    "abre um chamado pra mim",
    "quero falar com um humano",
    "tem atendente?",
    "chama o suporte da Velo",
  ])("pedido direto: %s", (texto) => expect(intencaoDeSuporte(texto)).toBe("pedido"));

  it.each([
    "deu erro ao publicar meu anúncio",
    "o painel não está carregando",
    "tô com um problema na minha conta",
    "travou na hora de pagar",
    "fui cobrado duas vezes",
  ])("relato de problema: %s", (texto) => expect(intencaoDeSuporte(texto)).toBe("problema"));

  it.each([
    "quero vender suporte de celular",
    "quero anunciar o suporte articulado para TV",
    "qual produto vende mais?",
    "um produto chamado fone bluetooth",
    "quero reembolso",
    "como cancelar minha assinatura",
    "",
  ])("não é suporte: %s", (texto) => expect(intencaoDeSuporte(texto)).toBeNull());

  it("separa o assunto do atendimento", () => {
    expect(categoriaDoRelato("fui cobrado duas vezes no pix")).toBe("financeiro");
    expect(categoriaDoRelato("deu erro ao publicar no mercado livre")).toBe("integracao");
    expect(categoriaDoRelato("não consigo entrar, esqueci a senha")).toBe("conta");
    expect(categoriaDoRelato("a tela travou")).toBe("bug");
  });
});
