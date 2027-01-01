import { useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import {
  BadgeDollarSign,
  BarChart3,
  FileSearch,
  LifeBuoy,
  type LucideIcon,
  MessagesSquare,
  PackageSearch,
  RefreshCcw,
  Settings2,
  ShoppingBag,
  Stethoscope,
  UsersRound,
} from "lucide-react";
import { AdminNewSidebar } from "@/components/admin/AdminNewSidebar";
import { AdminTopSearch, AdminTopTools } from "@/components/admin/AdminCleanTopbar";
import { AdminStatusStrip } from "@/components/admin/AdminStatusStrip";
import { AdminSetupCard } from "@/components/admin/AdminSetupCard";
import { WorkSidebar } from "@/components/admin/work/WorkSidebar";
import { WorkTopbar } from "@/components/admin/work/WorkTopbar";
import { isWorkPath } from "@/lib/adminWork";
import { useLocation } from "react-router-dom";
import { AdminMobileNav } from "@/components/admin/AdminMobileNav";
import { AtPageHead } from "@/components/admin/AdminAtelier";
import { markAdminSetupStep } from "@/lib/adminSetup";
import { OLD_ADMIN_SEARCH_ITEMS } from "@/components/admin/oldAdminNav";
import { OldAdminMobileMenu, OldAdminShell } from "@/components/admin/OldAdminShell";
import SearchPalette from "@/components/dashboard/SearchPalette";
import { getAdminPanelStyle } from "@/lib/adminPanelStyle";
import { AdminNotificationsBell, AdminSaleToast } from "@/components/admin/AdminSaleNotifications";
import { useAdminSaleWatcher } from "@/hooks/useAdminSaleWatcher";
import { ADMIN_PAGE_SCROLL_CLASS, AdminLayoutContext } from "@/components/admin/adminLayoutContext";
import { Activity, BriefcaseBusiness } from "lucide-react";
import "@/styles/admin-theme.css";
import "@/styles/admin-dark.css";
import "@/styles/admin-dark-classes.css";
import "@/styles/admin-atelier.css";
import "@/styles/admin-clean.css";
import "@/styles/admin-work.css";
import "@/styles/admin-painel.css";
import "@/styles/admin-sidebar.css";

type AdminSection =
  | "dashboard"
  | "users"
  | "sales"
  | "revenue"
  | "plans"
  | "commissions"
  | "support"
  | "refunds"
  | "evidence"
  | "diagnostics"
  | "tracking"
  | "helpCenter"
  | "settings"
  | "work";

type AdminShellProps = {
  active: AdminSection;
  userId: string;
  children: ReactNode;
  fullBleed?: boolean;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
};

export type AdminTheme = "light" | "dark";

const THEME_STORAGE_KEY = "velo:admin-theme";
/** O painel antigo é escuro: o Work abre escuro nele, sem mexer no tema do painel atual. */
const OLD_WORK_THEME_STORAGE_KEY = "velo:admin-antigo-work-theme";

/** Versão clara (branca, desenho limpo) é o padrão; "dark" só quando escolhida. */
const getStoredTheme = (key: string, fallback: AdminTheme): AdminTheme => {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === "dark" || stored === "light" ? stored : fallback;
  } catch {
    return fallback;
  }
};

const SECTION_LABEL: Record<AdminSection, string> = {
  dashboard: "Visão geral",
  users: "Usuários",
  sales: "Vendas",
  revenue: "Receita",
  plans: "Planos",
  commissions: "Afiliados",
  support: "Suporte",
  refunds: "Reembolsos",
  evidence: "Evidências",
  diagnostics: "Consulta",
  tracking: "Rastreio",
  helpCenter: "Central de ajuda",
  settings: "Integrações",
  work: "Work",
};

const SECTION_ICON: Record<AdminSection, LucideIcon> = {
  dashboard: BarChart3,
  users: UsersRound,
  sales: ShoppingBag,
  revenue: BarChart3,
  plans: PackageSearch,
  commissions: BadgeDollarSign,
  support: MessagesSquare,
  refunds: RefreshCcw,
  evidence: FileSearch,
  diagnostics: Stethoscope,
  tracking: Activity,
  helpCenter: LifeBuoy,
  settings: Settings2,
  work: BriefcaseBusiness,
};

const PageHeader = ({
  active,
  title,
  subtitle,
  actions,
}: {
  active: AdminSection;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}) => {
  return (
    <>
      <AtPageHead icon={SECTION_ICON[active]} title={title || SECTION_LABEL[active]} />
      {subtitle || actions ? (
        <div className="at-page-wrap !pb-0 !pt-0">
          {subtitle ? <p className="admin-kpi-subtitle max-w-2xl">{subtitle}</p> : null}
          {actions ? <div className="admin-header-actions mt-3 flex flex-wrap items-center">{actions}</div> : null}
        </div>
      ) : null}
    </>
  );
};

/**
 * Moldura do admin: barra de cima, sidebar, tema, busca e navegação do
 * celular. `children` é a área de conteúdo à direita da sidebar.
 *
 * `painelAntigo`: o Work aberto por quem usa o painel antigo. A moldura do Work é
 * a mesma; mudam só as partes do painel em volta (menu do celular, busca, e sem os
 * avisos de venda, que só existem no atual).
 */
const WORK_SIDE_KEY = "velo:admin-work-lateral";

export const AdminFrame = ({ children, painelAntigo = false }: { children: ReactNode; painelAntigo?: boolean }) => {
  const location = useLocation();
  const workMode = isWorkPath(location.pathname);
  const noSuporte = location.pathname.startsWith("/admin/suporte");
  const [workSideOpen, setWorkSideOpen] = useState(() => {
    try {
      return window.localStorage.getItem(WORK_SIDE_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const setWorkSide = useCallback((value: boolean) => {
    setWorkSideOpen(value);
    try {
      window.localStorage.setItem(WORK_SIDE_KEY, value ? "1" : "0");
    } catch {
      // armazenamento bloqueado: vale só nesta visita
    }
  }, []);

  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => {
    setSearchOpen(true);
    markAdminSetupStep("busca");
  }, []);
  const themeKey = painelAntigo ? OLD_WORK_THEME_STORAGE_KEY : THEME_STORAGE_KEY;
  const [theme, setTheme] = useState<AdminTheme>(() => getStoredTheme(themeKey, painelAntigo ? "dark" : "light"));
  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(themeKey, next);
      } catch {
        // armazenamento bloqueado: o tema vale só nesta visita
      }
      return next;
    });
  }, [themeKey]);

  // vendas (assinaturas pagas) em tempo real: som, aviso e valor no painel
  useAdminSaleWatcher(!painelAntigo);

  // "/" (fora de campos de texto) e ⌘K / Ctrl+K abrem a busca
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      } else if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openSearch]);

  useLayoutEffect(() => {
    document.documentElement.classList.add("velo-admin-surface");
    return () => document.documentElement.classList.remove("velo-admin-surface");
  }, []);

  return (
    <div
      className="velo-admin-root admin-frame flex h-screen flex-col overflow-hidden max-md:h-[100dvh]"
      data-admin-theme={theme}
      data-admin-mode={workMode ? "work" : "painel"}
      data-sem-barra={noSuporte || undefined}
    >
      {painelAntigo ? <OldAdminMobileMenu /> : null}
      {workMode ? null : (
        <AdminStatusStrip
          search={<AdminTopSearch onOpenSearch={openSearch} />}
          tools={<AdminTopTools theme={theme} onToggleTheme={toggleTheme} bell={<AdminNotificationsBell />} />}
        />
      )}
      <div className="admin-frame-body flex min-h-0 flex-1 overflow-hidden">
        {workMode ? (
          workSideOpen ? (
            <WorkSidebar
              theme={theme}
              onToggleTheme={toggleTheme}
              onOpenSearch={openSearch}
              onCollapse={() => setWorkSide(false)}
              showSetup={!painelAntigo}
            />
          ) : null
        ) : (
          <AdminNewSidebar theme={theme} onToggleTheme={toggleTheme} onOpenSearch={openSearch} />
        )}
        <div className="admin-shell-main relative flex min-w-0 flex-1 flex-col">
          {workMode ? (
            <WorkTopbar
              theme={theme}
              onToggleTheme={toggleTheme}
              onOpenSearch={openSearch}
              bell={painelAntigo ? null : <AdminNotificationsBell />}
              sidebarOpen={workSideOpen}
              onOpenSidebar={() => setWorkSide(true)}
            />
          ) : null}
          <div className="relative min-h-0 flex-1">{children}</div>
          {/* no Suporte o cartão cairia em cima do botão de enviar resposta */}
          {workMode || noSuporte ? null : (
            <div className="at-setup-float max-md:hidden">
              <AdminSetupCard theme={theme} onToggleTheme={toggleTheme} onOpenSearch={openSearch} />
            </div>
          )}
        </div>
      </div>

      {painelAntigo ? null : (
        <>
          <AdminSaleToast />
          <AdminMobileNav />
        </>
      )}
      <SearchPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        isAdmin
        adminPages={painelAntigo ? OLD_ADMIN_SEARCH_ITEMS : undefined}
      />
    </div>
  );
};

export const AdminShell = ({ children, active, fullBleed = false, title, subtitle, actions }: AdminShellProps) => {
  const insideLayout = useContext(AdminLayoutContext);
  const [panelStyle] = useState(() => getAdminPanelStyle());

  const content = fullBleed ? (
    children
  ) : (
    <div className="min-h-full">
      <PageHeader active={active} title={title} subtitle={subtitle} actions={actions} />
      <div className="at-page-wrap !pt-4">{children}</div>
    </div>
  );

  // Dentro do AdminLayout a moldura já existe: a página entrega só o conteúdo.
  if (insideLayout) return <>{content}</>;

  if (panelStyle === "old") {
    return (
      <OldAdminShell paginaNova work={active === "work"} active={active === "work" ? "dashboard" : active} userId="admin" fullBleed={fullBleed} title={title} subtitle={subtitle} actions={actions}>
        {children}
      </OldAdminShell>
    );
  }

  return (
    <AdminFrame>
      <main className={`h-full ${ADMIN_PAGE_SCROLL_CLASS}`}>{content}</main>
    </AdminFrame>
  );
};
