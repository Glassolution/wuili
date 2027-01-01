import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Menu, X } from "lucide-react";
import { OldAdminNewSidebar } from "@/components/admin/OldAdminNewSidebar";
import "@/styles/admin-old-dark-classes.css";
import "@/styles/admin-old-dark.css";
import { isOldAdminNavItemActive, OLD_ADMIN_NAV_GROUPS } from "@/components/admin/oldAdminNav";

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
  | "settings";

type OldAdminShellProps = AdminShellProps & {
  /** Conteúdo que depende do CSS do painel atual (as páginas *Old só passam quando usam os painéis dele). */
  paginaNova?: boolean;
  work?: boolean;
};

type AdminShellProps = {
  active: AdminSection;
  userId: string;
  children: ReactNode;
  fullBleed?: boolean;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
};

const SECTION_LABEL: Record<AdminSection, string> = {
  dashboard: "Painel",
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
};

/**
 * Cores da moldura (menu lateral, barra e gaveta do celular). São tons do admin atual
 * (src/styles/admin-painel.css): trocou aqui, trocou em todas as telas do painel antigo.
 * Base preta e cinza; o azul é só cor secundária (contador).
 */
const CORES_DA_MOLDURA = {
  "--old-side": "#0f0f0f",
  "--old-side-text": "#e3e3e3",
  "--old-side-muted": "#a3a3a3",
  "--old-side-hover": "#262626",
  "--old-side-active": "#333333",
  "--old-side-line": "#2e2e2e",
  "--old-side-badge": "#1d4ed8",
  "--old-page": "#1a1a1a",
  "--old-well": "#141414",
} as CSSProperties;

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
}) => (
  <header className="flex flex-col gap-4 border-b border-[#e3e3e3] px-4 py-5 sm:px-6 md:flex-row md:items-end md:justify-between md:px-8 md:py-7">
    <div className="min-w-0">
      <p className="text-[11px] font-medium text-[#616161]">Admin / {SECTION_LABEL[active]}</p>
      {title ? <h1 className="mt-3 text-[22px] font-semibold tracking-[-0.03em] text-[#303030] sm:text-[24px]">{title}</h1> : null}
      {subtitle ? <p className="mt-2 max-w-2xl text-[12.5px] leading-5 text-[#616161]">{subtitle}</p> : null}
    </div>
    {actions ? <div className="flex flex-shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

const OldAdminMobileBar = ({ onOpenMenu }: { onOpenMenu: () => void }) => {
  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 bg-[var(--old-side)] px-3 md:hidden">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Abrir menu do admin"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-[9px] text-white transition active:bg-[var(--old-side-active)]"
      >
        <Menu size={19} strokeWidth={2} />
      </button>
      <Link to="/admin/painel" className="flex min-w-0 items-center gap-2 text-white no-underline" aria-label="Velo Admin">
        <img src="/logo.png" alt="" className="h-7 w-7 shrink-0 object-contain" />
        <span className="truncate text-[14px] font-semibold tracking-[-0.025em]">Velo Admin</span>
      </Link>
    </header>
  );
};

/** Com o Work aberto, as telas dele entram logo abaixo do item Work. */
const menuDoCelular = (pathname: string) =>
  OLD_ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.flatMap((item) =>
      item.children && isOldAdminNavItemActive(pathname, item.to) ? [item, ...item.children] : [item],
    ),
  }));

const OldAdminMobileDrawer = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { pathname } = useLocation();

  return (
    <div className={`fixed inset-0 z-[80] md:hidden ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <button
        type="button"
        aria-label="Fechar menu"
        onClick={onClose}
        className={`absolute inset-0 bg-black/35 transition-opacity ${open ? "opacity-100" : "opacity-0"}`}
      />
      <aside
        className={`absolute bottom-0 left-0 top-0 flex w-[82vw] max-w-[320px] flex-col bg-[var(--old-side)] px-4 py-4 transition-transform duration-200 ${
          open ? "translate-x-0 shadow-[18px_0_45px_rgba(15,23,42,0.2)]" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between">
          <Link to="/admin/painel" onClick={onClose} className="flex min-w-0 items-center gap-2 text-white no-underline" aria-label="Velo Admin">
            <img src="/logo.png" alt="" className="h-8 w-8 shrink-0 object-contain" />
            <span className="truncate text-[15px] font-semibold tracking-[-0.025em]">Velo Admin</span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu do admin"
            className="grid h-9 w-9 place-items-center rounded-[9px] text-[var(--old-side-text)] active:bg-[var(--old-side-active)]"
          >
            <X size={17} />
          </button>
        </div>

        <nav aria-label="Navegação do admin" className="velo-scroll-oculto mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto">
          {menuDoCelular(pathname).map((group) => (
            <section key={group.id} aria-label={group.label}>
              <p className="px-3 pb-1 text-[12px] font-medium text-[var(--old-side-muted)]">{group.label}</p>
              {group.items.map((item) => {
                const current = item.children ? pathname === item.to : isOldAdminNavItemActive(pathname, item.to);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onClose}
                    aria-current={current ? "page" : undefined}
                    className={`flex h-11 items-center gap-3 shrink-0 rounded-[9px] px-3 text-[14px] font-medium no-underline transition ${
                      current
                        ? "old-nav-active text-white"
                        : "text-[var(--old-side-text)] hover:bg-[var(--old-side-hover)] hover:text-white"
                    }`}
                  >
                    <span className={`grid h-6 w-6 shrink-0 place-items-center ${current ? "text-white" : "text-[var(--old-side-muted)]"}`}>
                      <Icon size={17} strokeWidth={1.75} />
                    </span>
                    {item.label}
                  </Link>
                );
              })}
            </section>
          ))}
        </nav>

        <Link
          to="/dashboard"
          onClick={onClose}
          className="mt-4 flex h-11 items-center justify-center gap-2 shrink-0 rounded-[9px] border border-[var(--old-side-line)] text-[13px] font-medium text-[var(--old-side-text)] no-underline"
        >
          <ArrowLeft size={14} />
          Voltar à Velo
        </Link>
      </aside>
    </div>
  );
};

/** Barra e gaveta do celular para telas com moldura própria (o Work), que não passam pelo OldAdminShell. */
export const OldAdminMobileMenu = () => {
  const [open, setOpen] = useState(false);
  return (
    <div className="contents" style={CORES_DA_MOLDURA} data-admin-native>
      <OldAdminMobileBar onOpenMenu={() => setOpen(true)} />
      <OldAdminMobileDrawer open={open} onClose={() => setOpen(false)} />
    </div>
  );
};

/**
 * Páginas que servem aos dois estilos do painel: o CSS delas só vale dentro de
 * `.velo-admin-root.admin-frame` (é onde moram também as variáveis --at-* do tema noturno).
 * O contêiner é `contents`: não tem caixa, então nada de fundo, altura ou margem muda, e a
 * barra lateral e o cabeçalho antigos ficam de fora.
 */
const EstiloDasPaginasNovas = ({ children, work }: { children: ReactNode; work: boolean }) => (
  <div className="velo-admin-root admin-frame contents" data-admin-theme="dark" data-admin-mode={work ? "work" : "painel"}>
    {children}
  </div>
);

export const OldAdminShell = ({ children, active, fullBleed = false, title, subtitle, actions, paginaNova = false, work = false }: OldAdminShellProps) => {
  const vestir = (conteudo: ReactNode) => (paginaNova ? <EstiloDasPaginasNovas work={work}>{conteudo}</EstiloDasPaginasNovas> : conteudo);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useLayoutEffect(() => {
    document.documentElement.classList.add("velo-admin-surface", "old-admin-dark");
    return () => document.documentElement.classList.remove("velo-admin-surface", "old-admin-dark");
  }, []);

  return (
    <div
      className="h-screen overflow-hidden bg-[var(--old-side)] text-[#f1f1f1]"
      style={{
        ...CORES_DA_MOLDURA,
        fontFamily:
          '"Inter Variable", "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <div className="flex h-full flex-col overflow-hidden md:flex-row">
        <OldAdminMobileBar onOpenMenu={() => setMobileMenuOpen(true)} />
        <OldAdminNewSidebar />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-[var(--old-page)] md:mt-2 md:rounded-tl-[14px]">
          {fullBleed ? (
            vestir(children)
          ) : (
            <div className="min-h-full">
              <PageHeader active={active} title={title} subtitle={subtitle} actions={actions ? vestir(actions) : undefined} />
              <div className="px-4 py-5 sm:px-6 md:px-8 md:py-7">{vestir(children)}</div>
            </div>
          )}
        </main>
      </div>
      <OldAdminMobileDrawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
    </div>
  );
};
