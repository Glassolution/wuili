import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminShell } from "@/components/admin/AdminShell";
import { OldAdminShell } from "@/components/admin/OldAdminShell";
import { Foto } from "@/components/admin/suporte/Foto";

vi.mock("@/components/admin/OldAdminNewSidebar", () => ({ OldAdminNewSidebar: () => <nav data-testid="barra" /> }));
vi.mock("@/lib/adminPanelStyle", () => ({ getAdminPanelStyle: () => "old" }));

const RAIZ = ".velo-admin-root.admin-frame";

describe("painel antigo", () => {
  beforeEach(() => document.body.replaceChildren());

  it.each([true, false])("página do painel atual recebe o estilo dela, e a barra antiga não (tela cheia: %s)", (fullBleed) => {
    const { getByTestId } = render(
      <MemoryRouter>
        <AdminShell active="users" userId="a" title="Título" fullBleed={fullBleed}>
          <p data-testid="pagina" />
        </AdminShell>
      </MemoryRouter>,
    );
    const raiz = getByTestId("pagina").closest(RAIZ);
    expect(raiz).toHaveAttribute("data-admin-theme", "light");
    expect(raiz).toHaveAttribute("data-admin-mode", "painel");
    expect(raiz).toHaveClass("contents");
    expect(getByTestId("barra").closest(".velo-admin-root")).toBeNull();
  });

  it("página do painel antigo continua sem o estilo novo", () => {
    const { getByTestId } = render(
      <MemoryRouter>
        <OldAdminShell active="sales" userId="a">
          <p data-testid="pagina" />
        </OldAdminShell>
      </MemoryRouter>,
    );
    expect(getByTestId("pagina").closest(".velo-admin-root")).toBeNull();
  });

  it("a foto do cliente tem tamanho no próprio elemento", () => {
    const { container } = render(<Foto image="https://exemplo.com/foto.jpg" />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("width", "40");
    expect(img).toHaveAttribute("height", "40");
    expect(img.style.maxWidth).toBe("100%");
  });
});
