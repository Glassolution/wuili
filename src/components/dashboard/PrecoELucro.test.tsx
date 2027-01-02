import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PrecoELucro from "./PrecoELucro";

const montar = (preco: number, aoMudarPreco = vi.fn()) => {
  render(<PrecoELucro custo={37} preco={preco} sugerido={74} lucro={preco - 37} aoMudarPreco={aoMudarPreco} />);
  return aoMudarPreco;
};

describe("conta do preço no modal de publicação", () => {
  it("mostra custo e lucro, com o aviso das taxas", () => {
    montar(100);
    expect(screen.getByText(/R\$\s37,00/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s63,00/)).toBeInTheDocument();
    expect(screen.getByText("Antes das taxas do Mercado Livre, frete e impostos.")).toBeInTheDocument();
  });

  it("deixa voltar ao preço sugerido e avisa quando não cobre o custo", () => {
    const aoMudarPreco = montar(30);
    expect(screen.getByText("Esse preço não cobre o custo do produto.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Usar R\$\s74,00/ }));
    expect(aoMudarPreco).toHaveBeenCalledWith("74");
  });

  it("aceita o preço com vírgula e mostra os centavos fora da edição", () => {
    const aoMudarPreco = montar(74);
    const campo = screen.getByLabelText("Você vende por");
    expect(campo).toHaveValue("74,00");
    fireEvent.focus(campo);
    expect([(campo as HTMLInputElement).selectionStart, (campo as HTMLInputElement).selectionEnd]).toEqual([0, 5]);
    fireEvent.change(campo, { target: { value: "1.119,90" } });
    expect(aoMudarPreco).toHaveBeenLastCalledWith("1119.90");
    fireEvent.change(campo, { target: { value: "1.250" } });
    expect(aoMudarPreco).toHaveBeenLastCalledWith("1250");
    fireEvent.change(campo, { target: { value: "89,999" } });
    expect(campo).toHaveValue("89,99");
    fireEvent.change(campo, { target: { value: "89.9" } });
    expect(aoMudarPreco).toHaveBeenLastCalledWith("89.9");
  });
});
