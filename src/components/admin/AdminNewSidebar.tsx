import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, History } from "lucide-react";
import {
  AiMagicIcon,
  Analytics01Icon,
  DashboardSquare01Icon,
  FileSearchIcon,
  HelpCircleIcon,
  Logout03Icon,
  Message01Icon,
  Moon02Icon,
  Robot01Icon,
  Route01Icon,
  Search01Icon,
  SidebarLeftIcon,
  StethoscopeIcon,
  Store01Icon,
  Sun03Icon,
  UserMultipleIcon,
  Wallet01Icon,
} from "hugeicons-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useUnreadSupportTickets } from "@/hooks/useUnreadSupportTickets";
import { preloadAdminPage } from "@/pages/admin/adminPages";
import { setAdminPanelStyle } from "@/lib/adminPanelStyle";
import type { AdminTheme } from "@/components/admin/AdminShell";
import { AdminSetupCard } from "@/components/admin/AdminSetupCard";

type NavChild = { label: string; to: string };

type NavIcon = typeof DashboardSquare01Icon;

type NavItem = {
  label: string;
  icon: NavIcon;
  to: string;
  /** Contador: "accent" = bolinha azul (algo pede atenção); "plain" = pílula neutra. */
  count?: { value: number; tone: "accent" | "plain"; label: string };
  /** Subpáginas: aparecem recuadas logo abaixo quando o item está ativo. */
  children?: NavChild[];
};

type NavSection = { id: string; label: string; items: NavItem[] };

const RAIL_STORAGE_KEY = "velo:admin-nav-rail";

const matchesPath = (pathname: string, to: string) => {
  const target = to.replace(/\/$/, "");
  return pathname === target || pathname.startsWith(`${target}/`);
};

const readStorage = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // armazenamento bloqueado: vale só nesta visita
  }
};

/**
 * Sidebar do admin novo, no desenho limpo: marca e botão de recolher no topo,
 * busca (⌘K ou /), três grupos com rótulo em maiúsculas e, embaixo, o cartão
 * de configuração. O item ativo fica numa pílula que desliza. Recolhida, vira
 * um trilho de ícones.
 */
export const AdminNewSidebar = ({
  onOpenSearch,
  theme,
  onToggleTheme,
}: {
  onOpenSearch: () => void;
  theme: AdminTheme;
  onToggleTheme: () => void;
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  const { data: unreadTickets = 0 } = useUnreadSupportTickets();
  // contas criadas hoje (desde a meia-noite deste computador)
  const { data: newUsersToday = 0 } = useQuery({
    queryKey: ["admin-sidebar-new-users-today"],
    queryFn: async () => {
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      const { count, error } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .gte("created_at", midnight.toISOString());
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
  const [rail, setRail] = useState(() => readStorage(RAIL_STORAGE_KEY) === "1");
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  const profileName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    (user?.email ? user.email.split("@")[0] : "Administrador");

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel("admin-sidebar-tickets")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_tickets" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["admin-sidebar-open-support-tickets"] });
        void queryClient.invalidateQueries({ queryKey: ["admin-support-tickets-crm"] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, user?.id]);

  // fecha o menu da conta ao clicar fora ou apertar Esc
  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);

  const toggleRail = () => {
    setRail((current) => {
      writeStorage(RAIL_STORAGE_KEY, current ? "0" : "1");
      return !current;
    });
    setAccountOpen(false);
  };

  const openClassicPanel = () => {
    setAdminPanelStyle("old");
    window.location.reload();
  };

  const signOutAndLeave = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const sections: NavSection[] = [
    {
      id: "principal",
      label: "Menu principal",
      items: [
        { label: "Visão geral", icon: DashboardSquare01Icon, to: "/admin/painel" },
        { label: "Vendas", icon: Analytics01Icon, to: "/admin/vendas" },
        {
          label: "Financeiro",
          icon: Wallet01Icon,
          to: "/admin/comissoes",
          children: [
            { label: "Afiliados", to: "/admin/comissoes" },
            { label: "Reembolsos", to: "/admin/reembolsos" },
          ],
        },
        {
          label: "Usuários",
          icon: UserMultipleIcon,
          to: "/admin/usuarios",
          count: { value: newUsersToday, tone: "plain", label: "contas novas hoje" },
        },
        {
          label: "Suporte",
          icon: Message01Icon,
          to: "/admin/suporte",
          count: { value: unreadTickets, tone: "accent", label: "não lidos" },
        },
      ],
    },
    {
      id: "ferramentas",
      label: "Ferramentas",
      items: [
        { label: "Assistente IA", icon: AiMagicIcon, to: "/admin/assistente-ia" },
        { label: "Rastreio", icon: Route01Icon, to: "/admin/rastreio" },
        { label: "Evidências", icon: FileSearchIcon, to: "/admin/evidencias" },
        { label: "Consulta", icon: StethoscopeIcon, to: "/admin/consulta" },
        { label: "Automação BOT", icon: Robot01Icon, to: "/admin/automacao-bot" },
        { label: "AliExpress", icon: Store01Icon, to: "/admin/aliexpress" },
      ],
    },
  ];

  const isItemActive = (item: NavItem) =>
    item.children ? item.children.some((child) => matchesPath(pathname, child.to)) : matchesPath(pathname, item.to);

  const renderItem = (item: NavItem) => {
    const active = isItemActive(item);
    const Icon = item.icon;
    const count = item.count && item.count.value > 0 ? item.count : null;
    return (
      <li key={item.to + item.label}>
        <Link
          to={item.to}
          aria-current={active && !item.children ? "page" : undefined}
          aria-label={rail ? item.label : undefined}
          title={rail ? item.label : undefined}
          data-active={active || undefined}
          className="at-nav-item"
          onMouseEnter={() => preloadAdminPage(item.to, queryClient)}
          onFocus={() => preloadAdminPage(item.to, queryClient)}
        >
          {active ? (
            <motion.span
              layoutId="at-nav-pill"
              aria-hidden="true"
              className="at-nav-pill"
              transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.9 }}
            />
          ) : null}
          <Icon aria-hidden="true" size={20} strokeWidth={1.5} />
          <span className="at-label min-w-0 flex-1 truncate">{item.label}</span>
          {count ? (
            <span className="at-nav-count" data-tone={count.tone} aria-label={`${count.value} ${count.label}`}>
              {count.value > 99 ? "99+" : count.value}
            </span>
          ) : null}
        </Link>
        <AnimatePresence initial={false}>
          {active && item.children && !rail ? (
            <motion.ul
              key="subitens"
              className="overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {item.children.map((child) => (
                <li key={child.to}>
                  <Link
                    to={child.to}
                    aria-current={matchesPath(pathname, child.to) ? "page" : undefined}
                    className="at-nav-subitem"
                    onMouseEnter={() => preloadAdminPage(child.to, queryClient)}
                    onFocus={() => preloadAdminPage(child.to, queryClient)}
                  >
                    {child.label}
                  </Link>
                </li>
              ))}
            </motion.ul>
          ) : null}
        </AnimatePresence>
      </li>
    );
  };

  return (
    <aside className="at-side relative hidden h-full shrink-0 flex-col md:flex" data-rail={rail || undefined} data-admin-native>
      {/* marca, conta e recolher */}
      <div className="at-side-head">
        <div ref={accountRef} className="at-workspace-wrap relative min-w-0 flex-1">
          <button
            type="button"
            className="at-workspace"
            aria-haspopup="menu"
            aria-expanded={accountOpen}
            aria-label={rail ? "Conta do admin" : undefined}
            onClick={() => setAccountOpen((open) => !open)}
          >
            <span className="at-workspace-mark" aria-hidden="true">
              <img src="/logo-branco.png" alt="" />
            </span>
            <span className="at-label at-workspace-name min-w-0 truncate text-left">Velo Admin</span>
          </button>
          {accountOpen ? (
            <div role="menu" className="at-menu at-account-menu">
              <div className="px-3 pb-2 pt-1.5">
                <p className="truncate text-[13px] font-medium text-[color:var(--at-text)]">{profileName}</p>
                <p className="truncate text-[12px] text-[color:var(--at-text-3)]">{user?.email ?? "Administrador"}</p>
              </div>
              <button
                type="button"
                role="menuitem"
                className="at-menu-item"
                onClick={() => {
                  setAccountOpen(false);
                  navigate("/dashboard");
                }}
              >
                <ArrowLeft aria-hidden="true" strokeWidth={1.7} />
                Voltar à Velo
              </button>
              <button type="button" role="menuitem" className="at-menu-item" onClick={openClassicPanel}>
                <History aria-hidden="true" strokeWidth={1.7} />
                Abrir painel clássico
              </button>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="at-side-toggle"
          onClick={toggleRail}
          aria-label={rail ? "Abrir a barra lateral" : "Recolher a barra lateral"}
          aria-expanded={!rail}
          title={rail ? "Abrir a barra lateral" : "Recolher a barra lateral"}
        >
          <SidebarLeftIcon aria-hidden="true" size={16} strokeWidth={1.5} />
        </button>
      </div>

      <nav aria-label="Navegação principal do admin" className="at-side-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="at-search-wrap">
          <button type="button" className="at-search" onClick={onOpenSearch} aria-label={rail ? "Buscar" : undefined} title={rail ? "Buscar (⌘K)" : undefined}>
            <Search01Icon aria-hidden="true" size={18} strokeWidth={1.5} />
            <span className="at-label flex-1 text-left">Buscar</span>
            <span className="at-label at-kbds" aria-hidden="true">
              <kbd>⌘</kbd>
              <kbd>K</kbd>
            </span>
          </button>
        </div>

        {sections.map((section) => (
          <section key={section.id} aria-label={section.label} className="at-nav-group">
            <p className="at-nav-section">{section.label}</p>
            <ul className="at-nav-list">{section.items.map(renderItem)}</ul>
          </section>
        ))}

        <section aria-label="Geral" className="at-nav-group">
          <p className="at-nav-section">Geral</p>
          <ul className="at-nav-list">
            {renderItem({ label: "Central de ajuda", icon: HelpCircleIcon, to: "/admin/central-de-ajuda" })}
            <li>
              <button
                type="button"
                className="at-nav-item w-full"
                onClick={onToggleTheme}
                aria-pressed={theme === "dark"}
                aria-label={rail ? "Aparência" : undefined}
                title={rail ? `Aparência: ${theme === "dark" ? "noturna" : "clara"}` : undefined}
              >
                {theme === "dark" ? (
                  <Moon02Icon aria-hidden="true" size={20} strokeWidth={1.5} />
                ) : (
                  <Sun03Icon aria-hidden="true" size={20} strokeWidth={1.5} />
                )}
                <span className="at-label min-w-0 flex-1 truncate text-left">Aparência</span>
                <span className="at-label at-nav-hint">{theme === "dark" ? "Noturna" : "Clara"}</span>
              </button>
            </li>
            <li>
              <button
                type="button"
                className="at-nav-item w-full"
                onClick={() => void signOutAndLeave()}
                aria-label={rail ? "Sair" : undefined}
                title={rail ? "Sair" : undefined}
              >
                <Logout03Icon aria-hidden="true" size={20} strokeWidth={1.5} />
                <span className="at-label min-w-0 flex-1 truncate text-left">Sair</span>
              </button>
            </li>
          </ul>
        </section>
      </nav>

      {!rail ? (
        <div className="at-side-foot">
          <AdminSetupCard theme={theme} onToggleTheme={onToggleTheme} onOpenSearch={onOpenSearch} />
        </div>
      ) : null}
    </aside>
  );
};

export default AdminNewSidebar;
