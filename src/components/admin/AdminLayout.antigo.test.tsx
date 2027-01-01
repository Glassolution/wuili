import { act, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AdminLayout } from "@/components/admin/AdminLayout";

vi.mock("@/lib/adminPanelStyle", () => ({ getAdminPanelStyle: () => "old" }));
vi.mock("@/pages/admin/adminPages", () => ({ preloadAdminPages: () => Promise.resolve() }));
vi.mock("@/components/admin/AdminNewSidebar", () => ({ AdminNewSidebar: () => null }));
vi.mock("@/components/admin/AdminStatusStrip", () => ({ AdminStatusStrip: () => null }));
vi.mock("@/components/admin/AdminCleanTopbar", () => ({ AdminTopSearch: () => null, AdminTopTools: () => null }));
vi.mock("@/components/admin/AdminSetupCard", () => ({ AdminSetupCard: () => null }));
vi.mock("@/components/admin/AdminMobileNav", () => ({ AdminMobileNav: () => <i data-testid="abas-do-atual" /> }));
vi.mock("@/components/admin/AdminSaleNotifications", () => ({ AdminNotificationsBell: () => null, AdminSaleToast: () => null }));
vi.mock("@/components/admin/work/WorkSidebar", () => ({ WorkSidebar: () => <i data-testid="menu-do-work" /> }));
vi.mock("@/components/admin/work/WorkTopbar", () => ({ WorkTopbar: () => <i data-testid="barra-do-work" /> }));
vi.mock("@/components/dashboard/SearchPalette", () => ({ default: () => null }));
const vigiarVendas = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useAdminSaleWatcher", () => ({ useAdminSaleWatcher: vigiarVendas }));

describe("Work no painel antigo", () => {
  it("abre com o menu e a barra dele, e as outras telas continuam com a moldura antiga", () => {
    let ir: (path: string) => void = () => undefined;
    const Tela = () => {
      ir = useNavigate();
      return <p data-testid="tela" />;
    };
    const { queryByTestId, getByLabelText, container } = render(
      <MemoryRouter initialEntries={["/admin/vendas"]}>
        <Routes>
          <Route element={<AdminLayout />}>
            <Route path="*" element={<Tela />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(queryByTestId("tela")).not.toBeNull();
    expect(queryByTestId("menu-do-work")).toBeNull();

    act(() => ir("/admin/work/notas"));
    expect(queryByTestId("tela")).not.toBeNull();
    expect(queryByTestId("menu-do-work")).not.toBeNull();
    expect(queryByTestId("barra-do-work")).not.toBeNull();
    expect(container.querySelector(".admin-frame")).toHaveAttribute("data-admin-theme", "dark");
    // no celular vale o menu antigo, não as abas do painel atual; e sem avisos de venda
    expect(getByLabelText("Abrir menu do admin")).toBeTruthy();
    expect(queryByTestId("abas-do-atual")).toBeNull();
    expect(vigiarVendas).toHaveBeenLastCalledWith(false);

    act(() => ir("/admin/vendas"));
    expect(queryByTestId("menu-do-work")).toBeNull();
  });
});
