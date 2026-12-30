import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import MlMissingInfoModal from "./MlMissingInfoModal";
import { PASSOS_MERCADO_ENVIOS, URL_ATIVAR_MERCADO_ENVIOS } from "../../../supabase/functions/_shared/mercadoEnvios";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const Rota = () => { const l = useLocation(); return <output>{l.pathname + l.search}</output>; };
const largura = (px: number) => { window.innerWidth = px; };
const abrir = (onClose = vi.fn()) => {
  render(<MemoryRouter><MlMissingInfoModal open onClose={onClose} sellerCodes={["mercadoenvios"]} /><Rota /></MemoryRouter>);
  return onClose;
};
afterEach(() => { largura(1024); vi.restoreAllMocks(); });

describe("aviso de anúncio sem Mercado Envios", () => {
  it.each([["celular", 375], ["computador", 1280]])("%s: motivo, passos, Mercado Livre, WhatsApp e ticket", (_n, px) => {
    largura(px);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const onClose = abrir();
    expect(screen.getByText(/fornecedora não consegue enviar/)).toBeInTheDocument();
    for (const p of PASSOS_MERCADO_ENVIOS) expect(screen.getByText(p)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Abrir o Mercado Livre/ }));
    expect(open).toHaveBeenCalledWith(URL_ATIVAR_MERCADO_ENVIOS, "_blank", expect.any(String));
    expect(screen.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", expect.stringContaining("wa.me/551152970385"));
    fireEvent.click(screen.getByRole("button", { name: /Abrir ticket/ }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText("/dashboard/configuracoes?tab=Suporte")).toBeInTheDocument();
  });
});
