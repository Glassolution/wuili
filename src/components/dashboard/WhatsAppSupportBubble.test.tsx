import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import WhatsAppSupportBubble from "./WhatsAppSupportBubble";

const botao = (rota: string, chatAberto?: boolean) => {
  render(
    <MemoryRouter initialEntries={[rota]}>
      <WhatsAppSupportBubble chatAberto={chatAberto} />
    </MemoryRouter>,
  );
  return screen.queryByRole("button", { name: "Abrir suporte da Velo" });
};

describe("bolha de suporte do painel", () => {
  it("aparece nas telas comuns", () => {
    expect(botao("/dashboard/pedidos")).not.toBeNull();
  });
  it("some com o chat do Tilo aberto", () => {
    expect(botao("/dashboard/pedidos", true)).toBeNull();
  });
  it.each(["/dashboard/atlas", "/dashboard/atlas/abc"])("some em %s", (rota) => {
    expect(botao(rota)).toBeNull();
  });
});
