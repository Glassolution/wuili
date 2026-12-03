import { useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import {
  BadgeDollarSign,
  BarChart3,
  Bot,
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
import { AdminMobileNav } from "@/components/admin/AdminMobileNav";
import { AtPageHead } from "@/components/admin/AdminAtelier";
import { markAdminSetupStep } from "@/lib/adminSetup";
import { OldAdminShell } from "@/components/admin/OldAdminShell";
import SearchPalette from "@/components/dashboard/SearchPalette";
import { getAdminPanelStyle } from "@/lib/adminPanelStyle";
import { AdminNotificationsBell, AdminSaleToast } from "@/components/admin/AdminSaleNotifications";
import { useAdminSaleWatcher } from "@/hooks/useAdminSaleWatcher";
import { ADMIN_PAGE_SCROLL_CLASS, AdminLayoutContext } from "@/components/admin/adminLayoutContext";
import { Activity } from "lucide-react";
import "@/styles/admin-theme.css";
import "@/styles/admin-dark.css";
import "@/styles/admin-dark-classes.css";
import "@/styles/admin-atelier.css";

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
  | "automation"
  | "helpCenter"
  | "settings";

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

/** Versão noturna (preta) é o padrão; "light" só quando escolhida. */
const getStoredTheme = (): AdminTheme => {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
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
  automation: "Automação BOT",
  helpCenter: "Central de ajuda",
  settings: "Integrações",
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
  automation: Bot,
  helpCenter: LifeBuoy,
  settings: Settings2,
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
        <div className="px-5 pt-5 lg:px-6">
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
 */
export const AdminFrame = ({ children }: { children: ReactNode }) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => {
    setSearchOpen(true);
    markAdminSetupStep("busca");
  }, []);
  const [theme, setTheme] = useState<AdminTheme>(getStoredTheme);
  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // armazenamento bloqueado: o tema vale só nesta visita
      }
      return next;
    });
  }, []);

  // vendas (assinaturas pagas) em tempo real: som, aviso e valor no painel
  useAdminSaleWatcher(true);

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
    >
      <div className="admin-frame-body flex min-h-0 flex-1 overflow-hidden">
        <AdminNewSidebar onOpenSearch={openSearch} theme={theme} onToggleTheme={toggleTheme} />
        <div className="admin-shell-main relative min-w-0 flex-1">
          {children}
          <div className="at-main-bell max-md:hidden">
            <AdminNotificationsBell />
          </div>
        </div>
      </div>

      <AdminSaleToast />
      <AdminMobileNav />
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} isAdmin />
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
      <div className="px-5 py-5 lg:px-6">{children}</div>
    </div>
  );

  // Dentro do AdminLayout a moldura já existe: a página entrega só o conteúdo.
  if (insideLayout) return <>{content}</>;

  if (panelStyle === "old") {
    return (
      <OldAdminShell active={active} userId="admin" fullBleed={fullBleed} title={title} subtitle={subtitle} actions={actions}>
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
