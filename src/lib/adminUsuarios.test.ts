import { describe, expect, it } from "vitest";
import { montarCsvDeUsuarios, paginasVisiveis } from "./adminUsuarios";

describe("paginasVisiveis", () => {
  it("mostra todas quando são poucas", () => {
    expect(paginasVisiveis(1, 1)).toEqual([1]);
    expect(paginasVisiveis(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("mostra pontas e vizinhas quando são muitas", () => {
    expect(paginasVisiveis(1, 858)).toEqual([1, 2, 3, 4, 5, "…", 858]);
    expect(paginasVisiveis(5, 858)).toEqual([1, "…", 4, 5, 6, "…", 858]);
    expect(paginasVisiveis(858, 858)).toEqual([1, "…", 854, 855, 856, 857, 858]);
  });
});

describe("montarCsvDeUsuarios", () => {
  const linha = { nome: "Ana", email: "ana@exemplo.com", acesso: "Ativo, Pro", ultimoAcesso: "", cadastro: "1 dez 2026" };
  it("separa com ponto e vírgula e escapa aspas", () => {
    const csv = montarCsvDeUsuarios([{ ...linha, nome: 'Ana "Bia"; Lima' }]);
    expect(csv.split("\r\n")[1]).toBe('"Ana ""Bia""; Lima";"ana@exemplo.com";"Ativo, Pro";"";"1 dez 2026"');
  });
  it("não deixa um nome virar fórmula na planilha", () => {
    expect(montarCsvDeUsuarios([{ ...linha, nome: "=HYPERLINK(1)" }])).toContain(`"'=HYPERLINK(1)"`);
  });
});
