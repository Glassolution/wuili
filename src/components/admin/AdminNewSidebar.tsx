import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BriefcaseBusiness,
  ChevronDown,
  LayoutDashboard,
  Ellipsis,
  History,
  LayoutGrid,
  type LucideIcon,
  type LucideProps,
  MessageSquare,
  Package,
  PanelLeft,
  Repeat,
  Sparkles,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useUnreadSupportTickets } from "@/hooks/useUnreadSupportTickets";
import { preloadAdminPage } from "@/pages/admin/adminPages";
import { setAdminPanelStyle } from "@/lib/adminPanelStyle";
import type { AdminTheme } from "@/components/admin/AdminShell";
import { NavHomeIcon, NavPersonIcon } from "@/components/admin/AdminNavIcons";
import { adminModeTarget } from "@/lib/adminWork";

type NavIcon = LucideIcon | typeof NavHomeIcon;

type NavCount = { value: number; tone: "accent" | "plain"; label: string };

/** Item de pasta: ou leva a uma página, ou faz uma ação (Aparência, Sair). */
type NavChild =
  | { label: string; to: string; count?: NavCount }
  | { label: string; onSelect: () => void; hint?: string; pressed?: boolean };

type NavLinkItem = { kind: "link"; label: string; icon: NavIcon; to: string; count?: NavCount };
type NavFolder = { kind: "folder"; id: string; label: string; icon: NavIcon; children: NavChild[] };

const RAIL_STORAGE_KEY = "velo:admin-nav-rail";
const FOLDERS_STORAGE_KEY = "velo:admin-nav-pastas";
/** Traço de 1,5px em qualquer tamanho, como os ícones da referência. */
const ICON: LucideProps = { size: 16, strokeWidth: 1.5, absoluteStrokeWidth: true };

const matchesPath = (pathname: string, to: string) => {
  const target = to.replace(/\/$/, "");
  return pathname === target || pathname.startsWith(`${target}/`);
};

const isLinkChild = (child: NavChild): child is Extract<NavChild, { to: string }> => "to" in child;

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

const readOpenFolders = () => {
  const raw = readStorage(FOLDERS_STORAGE_KEY);
  if (!raw) return new Set<string>();
  try {
    const parsed: unknown = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
};

/**
 * Sidebar do admin novo no desenho da referência: conta no topo, os atalhos
 * do dia a dia soltos, sem rótulo, e o resto em pastas que abrem e fecham sob
 * o rótulo "Operação". A pasta da página aberta já vem aberta; as outras
 * lembram como você deixou. Recolhida, vira um trilho de ícones.
 */
export const AdminNewSidebar = ({
  theme,
  onToggleTheme,
}: {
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
  // pedidos de reembolso esperando análise (mesma chave da faixa do topo)
  const { data: pendingRefunds = 0 } = useQuery({
    queryKey: ["admin-strip-pending-refunds"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("refund_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 30_000,
    retry: false,
  });
  const [rail, setRail] = useState(() => readStorage(RAIL_STORAGE_KEY) === "1");
  const [openFolders, setOpenFolders] = useState(readOpenFolders);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const switchMode = (target: "painel" | "work") => {
    if (target === "painel") return;
    navigate(adminModeTarget("work"));
  };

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

  const topItems: NavLinkItem[] = [
    { kind: "link", label: "Visão geral", icon: NavHomeIcon, to: "/admin/painel" },
    { kind: "link", label: "Vendas", icon: Repeat, to: "/admin/vendas" },
    {
      kind: "link",
      label: "Usuários",
      icon: NavPersonIcon,
      to: "/admin/usuarios",
      count: { value: newUsersToday, tone: "plain", label: "contas novas hoje" },
    },
    {
      kind: "link",
      label: "Suporte",
      icon: MessageSquare,
      to: "/admin/suporte",
      count: { value: unreadTickets, tone: "accent", label: "não lidos" },
    },
  ];

  const folders: NavFolder[] = [
    {
      kind: "folder",
      id: "financeiro",
      label: "Financeiro",
      icon: Wallet,
      children: [
        { label: "Afiliados", to: "/admin/comissoes" },
        {
          label: "Reembolsos",
          to: "/admin/reembolsos",
          count: { value: pendingRefunds, tone: "accent", label: "esperando análise" },
        },
      ],
    },
    {
      kind: "folder",
      id: "pedidos",
      label: "Pedidos",
      icon: Package,
      children: [
        { label: "Rastreio", to: "/admin/rastreio" },
        { label: "Evidências", to: "/admin/evidencias" },
        { label: "AliExpress", to: "/admin/aliexpress" },
      ],
    },
    {
      kind: "folder",
      id: "automacao",
      label: "Automação",
      icon: Sparkles,
      children: [
        { label: "Assistente IA", to: "/admin/assistente-ia" },
        { label: "Automação BOT", to: "/admin/automacao-bot" },
      ],
    },
    {
      kind: "folder",
      id: "ferramentas",
      label: "Ferramentas",
      icon: LayoutGrid,
      children: [
        { label: "Consulta", to: "/admin/consulta" },
        { label: "Central de ajuda", to: "/admin/central-de-ajuda" },
      ],
    },
    {
      kind: "folder",
      id: "mais",
      label: "Mais",
      icon: Ellipsis,
      children: [
        {
          label: "Aparência",
          onSelect: onToggleTheme,
          hint: theme === "dark" ? "Noturna" : "Clara",
          pressed: theme === "dark",
        },
        { label: "Voltar à Velo", to: "/dashboard" },
        { label: "Sair", onSelect: () => void signOutAndLeave() },
      ],
    },
  ];

  const folderHasActive = (folder: NavFolder) =>
    folder.children.some((child) => isLinkChild(child) && child.to.startsWith("/admin") && matchesPath(pathname, child.to));

  // ao entrar numa página, a pasta dela abre sozinha
  const activeFolderId = folders.find(folderHasActive)?.id;
  useEffect(() => {
    if (!activeFolderId) return;
    setOpenFolders((current) => {
      if (current.has(activeFolderId)) return current;
      const next = new Set(current).add(activeFolderId);
      writeStorage(FOLDERS_STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }, [activeFolderId]);

  const toggleFolder = (id: string) => {
    if (rail) {
      // recolhida: abre a barra já com a pasta aberta
      toggleRail();
      if (openFolders.has(id)) return;
    }
    setOpenFolders((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeStorage(FOLDERS_STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  };

  const renderCount = (count?: NavCount) =>
    count && count.value > 0 ? (
      <span className="at-nav-count" data-tone={count.tone} aria-label={`${count.value} ${count.label}`}>
        {count.value > 99 ? "99+" : count.value}
      </span>
    ) : null;

  const renderLink = (item: NavLinkItem) => {
    const active = matchesPath(pathname, item.to);
    const Icon = item.icon;
    return (
      <li key={item.to}>
        <Link
          to={item.to}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? item.label : undefined}
          title={rail ? item.label : undefined}
          data-active={active || undefined}
          className="at-nav-item"
          onMouseEnter={() => preloadAdminPage(item.to, queryClient)}
          onFocus={() => preloadAdminPage(item.to, queryClient)}
        >
          <Icon aria-hidden="true" {...ICON} />
          <span className="at-label min-w-0 flex-1 truncate">{item.label}</span>
          {renderCount(item.count)}
        </Link>
      </li>
    );
  };

  const renderChild = (child: NavChild) => {
    if (isLinkChild(child)) {
      const current = matchesPath(pathname, child.to);
      return (
        <li key={child.label}>
          <Link
            to={child.to}
            aria-current={current ? "page" : undefined}
            className="at-nav-subitem"
            onMouseEnter={() => preloadAdminPage(child.to, queryClient)}
            onFocus={() => preloadAdminPage(child.to, queryClient)}
          >
            <span className="min-w-0 flex-1 truncate">{child.label}</span>
            {renderCount(child.count)}
          </Link>
        </li>
      );
    }
    return (
      <li key={child.label}>
        <button
          type="button"
          className="at-nav-subitem w-full"
          onClick={child.onSelect}
          aria-pressed={child.pressed}
        >
          <span className="min-w-0 flex-1 truncate text-left">{child.label}</span>
          {child.hint ? <span className="at-nav-hint">{child.hint}</span> : null}
        </button>
      </li>
    );
  };

  const renderFolder = (folder: NavFolder) => {
    const open = openFolders.has(folder.id) && !rail;
    const hasActive = folderHasActive(folder);
    const Icon = folder.icon;
    const listId = `at-pasta-${folder.id}`;
    return (
      <li key={folder.id}>
        <button
          type="button"
          className="at-nav-item at-nav-folder w-full"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={rail ? folder.label : undefined}
          title={rail ? folder.label : undefined}
          data-has-active={(hasActive && !open) || undefined}
          onClick={() => toggleFolder(folder.id)}
        >
          <Icon aria-hidden="true" {...ICON} />
          <span className="at-label min-w-0 flex-1 truncate text-left">{folder.label}</span>
          {!rail ? (
            <ChevronDown aria-hidden="true" {...ICON} className="at-nav-caret" data-open={open || undefined} />
          ) : null}
        </button>
        <AnimatePresence initial={false}>
          {open ? (
            <motion.ul
              key="itens"
              id={listId}
              className="at-nav-sublist overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {folder.children.map(renderChild)}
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
              V
            </span>
            <span className="at-label min-w-0 flex-1 text-left">
              <span className="at-workspace-name block truncate">Velo Admin</span>
              <span className="at-workspace-sub block truncate">Velo</span>
            </span>
            <ChevronDown aria-hidden="true" {...ICON} className="at-label at-workspace-caret" />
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
          <PanelLeft aria-hidden="true" {...ICON} />
        </button>
      </div>

      {/* chave Painel / Work: troca a sidebar e as páginas do admin */}
      <div className="at-mode" role="tablist" aria-label="Modo do admin" data-mode="painel">
        <span className="at-mode-thumb" aria-hidden="true" />
        <button
          type="button"
          role="tab"
          aria-selected
          className="at-mode-option"
          onClick={() => switchMode("painel")}
          title={rail ? "Painel" : undefined}
          aria-label={rail ? "Painel" : undefined}
        >
          <LayoutDashboard aria-hidden="true" {...ICON} size={14} />
          <span className="at-label">Painel</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={false}
          className="at-mode-option"
          onClick={() => switchMode("work")}
          title={rail ? "Work" : undefined}
          aria-label={rail ? "Work" : undefined}
        >
          <BriefcaseBusiness aria-hidden="true" {...ICON} size={14} />
          <span className="at-label">Work</span>
        </button>
      </div>

      <nav aria-label="Navegação principal do admin" className="at-side-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <section aria-label="Atalhos" className="at-nav-group">
          <ul className="at-nav-list">{topItems.map(renderLink)}</ul>
        </section>
        <section aria-label="Operação" className="at-nav-group">
          <p className="at-nav-section">Operação</p>
          <ul className="at-nav-list">{folders.map(renderFolder)}</ul>
        </section>
      </nav>
    </aside>
  );
};

export default AdminNewSidebar;
