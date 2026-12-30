import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, temPlanoAtivo } = vi.hoisted(() => ({
  auth: { user: { id: "u1", email: "a@b.com" } as unknown, role: "user" as string | null, loading: false },
  temPlanoAtivo: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {}, isSupabaseEnabled: true }));
vi.mock("@/lib/acessoPago", async (original) => ({ ...(await original<typeof import("@/lib/acessoPago")>()), temPlanoAtivo }));

import ExigePlano from "./ExigePlano";

const Endereco = () => {
  const { pathname, search } = useLocation();
  return <p>{`foi para ${pathname}${search}`}</p>;
};
const abrir = (rota: string) =>
  render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes>
        <Route path="/dashboard/*" element={<ExigePlano><p>painel aberto</p></ExigePlano>} />
        <Route path="*" element={<Endereco />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  Object.assign(auth, { user: { id: "u1", email: "a@b.com" }, role: "user", loading: false });
  temPlanoAtivo.mockReset();
});

describe("ExigePlano", () => {
  it("manda quem não tem plano para /planos, em qualquer página do painel", async () => {
    temPlanoAtivo.mockResolvedValue(false);
    abrir("/dashboard/catalogo");
    expect(await screen.findByText("foi para /planos")).toBeTruthy();
    expect(screen.queryByText("painel aberto")).toBeNull();
  });

  it("leva o aviso do checkout junto", async () => {
    temPlanoAtivo.mockResolvedValue(false);
    abrir("/dashboard/planos?checkout=cancelado");
    expect(await screen.findByText("foi para /planos?checkout=cancelado")).toBeTruthy();
  });

  it("abre o painel para quem pagou e só depois da resposta", async () => {
    temPlanoAtivo.mockResolvedValue(true);
    abrir("/dashboard");
    expect(screen.queryByText("painel aberto")).toBeNull();
    expect(await screen.findByText("painel aberto")).toBeTruthy();
  });

  it("espera o papel da conta antes de mandar embora", async () => {
    auth.role = null;
    temPlanoAtivo.mockResolvedValue(false);
    abrir("/dashboard");
    await vi.waitFor(() => expect(temPlanoAtivo).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByText(/foi para/)).toBeNull();
  });

  it("falha de leitura não manda o cliente para os planos", async () => {
    temPlanoAtivo.mockRejectedValue(new Error("rede"));
    abrir("/dashboard");
    expect(await screen.findByText("Não conseguimos conferir sua assinatura", {}, { timeout: 4500 })).toBeTruthy();
    expect(screen.queryByText(/foi para/)).toBeNull();
  });

  it("admin entra sem plano e quem não tem login vai para /login", async () => {
    temPlanoAtivo.mockResolvedValue(false);
    auth.role = "admin";
    const tela = abrir("/dashboard");
    expect(await screen.findByText("painel aberto")).toBeTruthy();
    tela.unmount();
    auth.user = null;
    abrir("/dashboard");
    expect(await screen.findByText("foi para /login")).toBeTruthy();
  });
});
