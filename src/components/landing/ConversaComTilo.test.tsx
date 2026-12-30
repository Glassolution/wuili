import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversaComTilo } from "./ConversaComTilo";

const revela = () => ({ "data-revela": "", style: {} });
// O texto parado (leitor de tela) sempre existe; a janela animada é o que está em aria-hidden.
const naJanela = (texto: RegExp) => screen.queryAllByText(texto).some((e) => e.closest("[aria-hidden='true']"));
const passa = (ms: number) => { for (let t = 0; t < ms; t += 20) act(() => { vi.advanceTimersByTime(20); }); };

let calmo = false;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: calmo }));
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private avisa: (e: { isIntersecting: boolean }[]) => void) {}
    observe() { this.avisa([{ isIntersecting: true }]); }
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); calmo = false; });

describe("ConversaComTilo", () => {
  it("começa com a primeira conversa pronta e segue sozinha para a próxima", () => {
    render(<ConversaComTilo revela={revela} />);
    expect(naJanela(/custo R\$\s17,50/)).toBe(true);
    passa(4000);
    expect(naJanela(/custo R\$\s17,50/)).toBe(false);
    passa(1600);
    expect(screen.getByText("Buscando...")).toBeTruthy();
    passa(2500);
    expect(screen.getByText("Online")).toBeTruthy();
    expect(naJanela(/você só paga o fornecedor quando vende/)).toBe(true);
  });

  it("com 'reduzir movimento' fica parada, mas os botões trocam a conversa inteira", () => {
    calmo = true;
    render(<ConversaComTilo revela={revela} />);
    passa(6000);
    expect(naJanela(/custo R\$\s17,50/)).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Quanto custa usar a Velo/ }));
    expect(naJanela(/7 dias, se você não gostar/)).toBe(true);
  });
});
