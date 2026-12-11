import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  HelpCircleIcon,
  Message01Icon,
  Moon02Icon,
  PlusSignIcon,
  RefreshIcon,
  Route01Icon,
  Search01Icon,
  Sun03Icon,
} from "hugeicons-react";
import type { AdminTheme } from "@/components/admin/AdminShell";

/**
 * Barra de cima do admin novo (desenho limpo, fundo branco): busca à
 * esquerda e, à direita, ajuda, avisos, aparência e o botão "+" com atalhos.
 */
export const AdminCleanTopbar = ({
  onOpenSearch,
  theme,
  onToggleTheme,
  bell,
}: {
  onOpenSearch: () => void;
  theme: AdminTheme;
  onToggleTheme: () => void;
  bell: ReactNode;
}) => {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const go = (to: string) => {
    setMenuOpen(false);
    navigate(to);
  };

  return (
    <div className="at-topbar max-md:hidden">
      <div className="at-topbar-inner">
        <button type="button" className="at-top-search" onClick={onOpenSearch}>
          <Search01Icon aria-hidden="true" size={15} strokeWidth={1.8} />
          <span className="flex-1 text-left">Buscar</span>
          <span className="at-top-kbd" aria-hidden="true">
            ⌘K
          </span>
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <Link to="/admin/central-de-ajuda" className="at-top-icon" aria-label="Central de ajuda" title="Central de ajuda">
            <HelpCircleIcon aria-hidden="true" size={18} strokeWidth={1.6} />
          </Link>
          <div className="at-top-bell">{bell}</div>
          <button
            type="button"
            className="at-top-icon"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Mudar para a aparência clara" : "Mudar para a aparência noturna"}
            title={theme === "dark" ? "Aparência clara" : "Aparência noturna"}
          >
            {theme === "dark" ? (
              <Sun03Icon aria-hidden="true" size={18} strokeWidth={1.6} />
            ) : (
              <Moon02Icon aria-hidden="true" size={18} strokeWidth={1.6} />
            )}
          </button>
          <div ref={menuRef} className="relative">
            <button
              type="button"
              className="at-top-plus"
              aria-label="Atalhos"
              title="Atalhos"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <PlusSignIcon aria-hidden="true" size={15} strokeWidth={2.4} />
            </button>
            {menuOpen ? (
              <div role="menu" className="at-menu right-0 top-[calc(100%+6px)] w-[230px]">
                <button type="button" role="menuitem" className="at-menu-item" onClick={() => go("/admin/suporte")}>
                  <Message01Icon aria-hidden="true" strokeWidth={1.7} />
                  Responder o suporte
                </button>
                <button type="button" role="menuitem" className="at-menu-item" onClick={() => go("/admin/reembolsos")}>
                  <RefreshIcon aria-hidden="true" strokeWidth={1.7} />
                  Ver reembolsos
                </button>
                <button type="button" role="menuitem" className="at-menu-item" onClick={() => go("/admin/rastreio?aba=pagou")}>
                  <Route01Icon aria-hidden="true" strokeWidth={1.7} />
                  Pagou e não publicou
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminCleanTopbar;
