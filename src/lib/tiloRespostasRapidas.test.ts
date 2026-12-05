import { describe, expect, it } from "vitest";

import { deveMostrarRespostasDeCategoria } from "@/lib/tiloRespostasRapidas";

describe("respostas rápidas do Tilo", () => {
  it("mostra os botões na última mensagem da etapa de categorias", () => {
    expect(deveMostrarRespostasDeCategoria("categorias", true)).toBe(true);
  });

  it("mantém os botões ocultos nas outras etapas", () => {
    expect(deveMostrarRespostasDeCategoria("nicho", true)).toBe(false);
    expect(deveMostrarRespostasDeCategoria("resumo", true)).toBe(false);
    expect(deveMostrarRespostasDeCategoria(null, true)).toBe(false);
  });

  it("oculta botões de categorias em mensagens antigas", () => {
    expect(deveMostrarRespostasDeCategoria("categorias", false)).toBe(false);
  });
});

import { it as caso, expect as esperar } from "vitest";
caso("mostra os botões na etapa do estilo da loja", () => {
  esperar(deveMostrarRespostasDeCategoria("modelo", true)).toBe(true);
});
