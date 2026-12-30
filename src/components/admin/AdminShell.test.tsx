import { act, render } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AdminFrame } from "@/components/admin/AdminShell";

vi.mock("@/components/admin/AdminNewSidebar", () => ({ AdminNewSidebar: () => null }));
vi.mock("@/components/admin/AdminStatusStrip", () => ({ AdminStatusStrip: () => null }));
vi.mock("@/components/admin/AdminCleanTopbar", () => ({ AdminTopSearch: () => null, AdminTopTools: () => null }));
vi.mock("@/components/admin/AdminSetupCard", () => ({ AdminSetupCard: () => <div data-testid="configuracao" /> }));
vi.mock("@/components/admin/AdminMobileNav", () => ({ AdminMobileNav: () => null }));
vi.mock("@/components/admin/AdminSaleNotifications", () => ({ AdminNotificationsBell: () => null, AdminSaleToast: () => null }));
vi.mock("@/components/admin/work/WorkSidebar", () => ({ WorkSidebar: () => null }));
vi.mock("@/components/admin/work/WorkTopbar", () => ({ WorkTopbar: () => null }));
vi.mock("@/components/dashboard/SearchPalette", () => ({ default: () => null }));
vi.mock("@/hooks/useAdminSaleWatcher", () => ({ useAdminSaleWatcher: () => undefined }));

describe("moldura do admin", () => {
  it("esconde a barra de cima e o cartão de configuração só no Suporte", () => {
    let ir: (path: string) => void = () => undefined;
    const Pagina = () => {
      ir = useNavigate();
      return null;
    };
    const { container, queryByTestId } = render(
      <MemoryRouter initialEntries={["/admin/painel"]}>
        <AdminFrame>
          <Pagina />
        </AdminFrame>
      </MemoryRouter>,
    );
    const semBarra = () => container.querySelector(".admin-frame")!.hasAttribute("data-sem-barra");
    expect([semBarra(), !!queryByTestId("configuracao")]).toEqual([false, true]);
    act(() => ir("/admin/suporte?ticket=1"));
    expect([semBarra(), !!queryByTestId("configuracao")]).toEqual([true, false]);
    act(() => ir("/admin/vendas"));
    expect([semBarra(), !!queryByTestId("configuracao")]).toEqual([false, true]);
  });
});
