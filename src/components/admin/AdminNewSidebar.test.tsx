import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminNewSidebar } from "@/components/admin/AdminNewSidebar";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, signOut: vi.fn() }) }));
vi.mock("@/hooks/useUnreadSupportTickets", () => ({ useUnreadSupportTickets: () => ({ data: 0 }) }));
vi.mock("@/components/admin/AdminSaleNotifications", () => ({ AdminNotificationsBell: () => null }));
vi.mock("@/pages/admin/adminPages", () => ({ preloadAdminPage: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const resposta = Promise.resolve({ count: 0, error: null });
  return { supabase: { from: () => ({ select: () => ({ gte: () => resposta, eq: () => resposta }) }) } };
});

const montar = (rota: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[rota]}>
        <AdminNewSidebar theme="light" onToggleTheme={vi.fn()} onOpenSearch={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const coluna = (area: string) => screen.queryByRole("navigation", { name: `Dentro de ${area}` });
const irPara = (area: string) => fireEvent.click(screen.getByRole("link", { name: area }));
const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Abrir o menu ao lado" }));

describe("sidebar do admin: Trackeamento dentro do Rastreio", () => {
  beforeEach(() => window.localStorage.clear());
  const item = (name: string) => screen.queryByRole("link", { name });

  it("só aparece ao clicar em Rastreio, e clicar de novo fecha", async () => {
    montar("/admin/vendas");
    expect(item("Trackeamento")).toBeNull();
    fireEvent.click(item("Rastreio")!);
    expect(item("Trackeamento")).toBeTruthy();
    expect(item("Rastreio")!.getAttribute("aria-current")).toBe("page");
    fireEvent.click(item("Rastreio")!);
    await waitFor(() => expect(item("Trackeamento")).toBeNull());
    fireEvent.click(item("Rastreio")!);
    fireEvent.click(item("Trackeamento")!);
    expect(item("Trackeamento")!.getAttribute("aria-current")).toBe("page");
    expect(item("Rastreio")!.getAttribute("aria-current")).toBeNull();
  });
});

describe("sidebar do admin: Suporte abre recolhido", () => {
  beforeEach(() => window.localStorage.clear());

  it("clicar em Suporte recolhe a coluna, e sair devolve ela às outras áreas", async () => {
    montar("/admin/vendas");
    expect(coluna("Vendas")).toBeTruthy();
    irPara("Suporte");
    await waitFor(() => expect(document.querySelector(".sb-painel")).toBeNull());
    irPara("Vendas");
    expect(coluna("Vendas")).toBeTruthy();
    expect(window.localStorage.getItem("velo:admin-nav-rail")).toBeNull();
  });

  it("aberta à mão, fica aberta dentro do Suporte e recolhe na próxima entrada", async () => {
    montar("/admin/suporte");
    expect(coluna("Suporte")).toBeNull();
    abrir();
    expect(coluna("Suporte")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Categorias" }));
    expect(coluna("Suporte")).toBeTruthy();
    irPara("Vendas");
    irPara("Suporte");
    await waitFor(() => expect(document.querySelector(".sb-painel")).toBeNull());
  });

  it("clicar de novo no ícone do Suporte recolhe", async () => {
    montar("/admin/suporte");
    abrir();
    irPara("Suporte");
    await waitFor(() => expect(document.querySelector(".sb-painel")).toBeNull());
  });
});
