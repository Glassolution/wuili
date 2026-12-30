import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Avaliacoes, type Avaliacao } from "./Avaliacoes";

const numeros = vi.hoisted(() => ({ lojistasQueVenderam: null as number | null }));
vi.mock("@/hooks/useNumerosDoFunil", () => ({ useNumerosDoFunil: () => ({ numeros, carregando: false }) }));

// O jsdom não tem IntersectionObserver: aqui o setor já nasce "perto".
vi.stubGlobal("IntersectionObserver", class {
  constructor(private avisa: (e: { isIntersecting: boolean }[]) => void) {}
  observe() { this.avisa([{ isIntersecting: true }]); }
  disconnect() {}
});

const revela = () => ({ "data-revela": "", style: {} });
const umaPessoa: Avaliacao = { frase: "Frase de teste.", nome: "Pessoa Teste" };
const mostra = (avaliacoes: Avaliacao[]) => render(<Avaliacoes revela={revela} avaliacoes={avaliacoes} />);

afterEach(() => {
  cleanup();
  numeros.lojistasQueVenderam = null;
});

describe("Avaliacoes", () => {
  it("não mostra estrelas de quem não deu nota, nem selo sem número do banco", () => {
    mostra([umaPessoa]);
    expect(screen.queryByRole("img", { name: /Nota/ })).toBeNull();
    expect(screen.queryByText(/venderam nos últimos 30 dias/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Mostrar mais/ })).toBeNull();
  });

  it("sem nenhuma avaliação, o setor não aparece", () => {
    expect(mostra([]).container.innerHTML).toBe("");
  });

  it("mostra a nota dada e o número que veio do banco", () => {
    numeros.lojistasQueVenderam = 194;
    mostra([{ ...umaPessoa, nota: 4 }]);
    expect(screen.getByRole("img", { name: "Nota 4 de 5" })).toBeTruthy();
    expect(screen.getByText("194 lojistas")).toBeTruthy();
  });

  it("com muitas avaliações, abre e fecha o mural pelo botão", () => {
    mostra(Array.from({ length: 8 }, (_, i) => ({ ...umaPessoa, nome: `Pessoa ${i}` })));
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais avaliações" }));
    expect(screen.getByRole("button", { name: "Mostrar menos avaliações" }).getAttribute("aria-expanded")).toBe("true");
  });
});
