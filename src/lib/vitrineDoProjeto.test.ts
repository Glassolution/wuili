import { describe, expect, it } from "vitest";
import { vitrineDoProjeto } from "./vitrineDoProjeto";

const dados = { nome: "Linho Claro", logo: null, capa: null, destaque: "#1B2A4A", fundo: null, fonte: "Geist", etiqueta: "Roupas", subtitulo: "", menu: ["Todos os produtos"], botao: "Ver", tituloDaSecao: "Novidades", itens: [], moda: true };

describe("vitrine guardada no projeto", () => {
  it("lê a vitrine que o Tilo montou", () => {
    const v = vitrineDoProjeto({ metadata: { template: "vitrine-moda", vitrineDoAtlas: { modelo: "vitrine-moda", dados } } });
    expect(v?.modelo).toBe("vitrine-moda");
    expect(v?.dados.nome).toBe("Linho Claro");
  });

  it("lê também as primeiras lojas, gravadas com o modelo antigo no nome", () => {
    expect(vitrineDoProjeto({ metadata: { template: "loja-2", vitrineDoAtlas: { modelo: "loja-2", dados } } })?.dados.nome).toBe("Linho Claro");
  });

  it("projeto sem vitrine (ou com dado quebrado) vai para o editor de sempre", () => {
    expect(vitrineDoProjeto(null)).toBeNull();
    expect(vitrineDoProjeto({ metadata: { template: "loja-1" } })).toBeNull();
    expect(vitrineDoProjeto({ metadata: { vitrineDoAtlas: { modelo: "vitrine-moda", dados: { nome: 1 } } } })).toBeNull();
    expect(vitrineDoProjeto({ metadata: [] })).toBeNull();
  });
});
