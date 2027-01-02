import { useEffect, useState, type ComponentType } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  ArrowLeftDoubleIcon,
  ChartIncreaseIcon,
  HelpCircleIcon,
  Notification03Icon,
  PackageIcon,
  Plug01Icon,
  PlusSignIcon,
  Settings02Icon,
  ShoppingBag01Icon,
  Tag01Icon,
  UserGroupIcon,
} from "hugeicons-react";
import { IconeGloboCursor, type IconeReferenciaProps } from "@/components/dashboard/SidebarIconesReferencia";
import SearchPalette from "@/components/dashboard/SearchPalette";
import SidebarAccountMenu from "@/components/dashboard/SidebarAccountMenu";
import SidebarRecentAtlasChats from "@/components/dashboard/SidebarRecentAtlasChats";
import { useAuth } from "@/contexts/AuthContext";
import { useUnreadNotificationCount } from "@/hooks/useUnreadNotificationCount";
import { isSupabaseEnabled, supabase } from "@/integrations/supabase/client";
import { ABRIR_BUSCA_EVENT } from "@/lib/abrirBusca";
import { ROTA_DAS_CONFIGURACOES } from "@/lib/abasDasConfiguracoes";
import { isAdminEmail } from "@/lib/adminAccess";
import { definirContaNoPainel } from "@/lib/contaNoPainel";
import { definirFimDoTeste } from "@/lib/prazoDoTeste";
import { ROTA_DO_SUPORTE } from "@/lib/tiloSuporte";
import { bestAccessSubscription, resolveAccessPlan } from "@/lib/subscriptionAccess";
import { AFFILIATE_APPLICATION_EVENT } from "@/pages/dashboard/AffiliateQuizPage";
import "./DashboardSidebar.css";

type IconeDoItem = ComponentType<IconeReferenciaProps>;

type NavItem = {
  id: string;
  label: string;
  Icon: IconeDoItem;
  to: string;
  end?: boolean;
  /**
   * Itens que dividem a mesma página e só mudam o `?tab=` (Suporte e
   * Configurações): o NavLink compara só o caminho e acenderia os dois.
   */
  ativoNaAba?: (aba: string | null) => boolean;
};

/** Sem título, os itens ficam soltos no alto (o "Home" e o "Agent" da referência). */
type NavSecao = { id: string; titulo?: string; itens: NavItem[] };

/*
  Sidebar no modelo "Fulcrum" que o dono mandou (02/01/2027): coluna branca, itens
  soltos no alto, seções com rótulo em maiúsculas (Geist Mono), Suporte e
  Configurações no pé e, por último, o card da conta com o selo do plano.
  As conversas recentes com o Tilo continuam (pedido do dono).
  Novo chat primeiro (02/01/2027), porque é o início do painel no computador
  (/dashboard, onde se conversa com o Tilo). Os ids são alvos do tour: não mudar.
*/
const SECOES: NavSecao[] = [
  {
    id: "principal",
    itens: [
      { id: "inicio", label: "Novo chat", Icon: PlusSignIcon, to: "/dashboard", end: true },
      { id: "catalogo", label: "Catálogo", Icon: ShoppingBag01Icon, to: "/dashboard/catalogo" },
    ],
  },
  {
    id: "criar",
    titulo: "Criar",
    itens: [
      // Conectar o Mercado Livre é o passo sem o qual não se vende.
      { id: "integracoes", label: "Integrações", Icon: Plug01Icon, to: "/dashboard/conexoes" },
      { id: "produtos-em-alta", label: "Produtos em alta", Icon: ChartIncreaseIcon, to: "/dashboard/produtos-em-alta" },
    ],
  },
  {
    id: "operacoes",
    titulo: "Operações",
    itens: [
      { id: "publicacoes", label: "Publicações", Icon: Tag01Icon, to: "/dashboard/publicacoes" },
      { id: "projetos", label: "Projetos", Icon: IconeGloboCursor, to: "/dashboard/projetos" },
      { id: "pedidos", label: "Pedidos", Icon: PackageIcon, to: "/dashboard/pedidos" },
      // Página própria desde 29/11/2026 (recebidas + preferências).
      { id: "notificacoes", label: "Notificações", Icon: Notification03Icon, to: "/dashboard/notificacoes" },
      // Voltou ao menu a pedido do dono (24/12/2026); tinha saído em 24/11.
      { id: "comunidade", label: "Comunidade", Icon: UserGroupIcon, to: "/dashboard/comunidade" },
    ],
  },
];

// A Central de Ajuda fica fora dos menus (só em /ajuda); aqui vai o atendimento.
const ITENS_DO_PE: NavItem[] = [
  { id: "suporte", label: "Suporte", Icon: HelpCircleIcon, to: ROTA_DO_SUPORTE, ativoNaAba: (aba) => aba === "Suporte" },
  { id: "configuracoes", label: "Configurações", Icon: Settings02Icon, to: ROTA_DAS_CONFIGURACOES, ativoNaAba: (aba) => aba !== "Suporte" },
];

const SIDEBAR_RECOLHIDA_KEY = "velo:sidebar:recolhida";

const lerRecolhida = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_RECOLHIDA_KEY) === "1";
  } catch {
    return false;
  }
};

type SidebarSubscription = {
  plan: string | null;
  status: string | null;
  provider?: string | null;
  is_trial: boolean | null;
  trial_ends_at: string | null;
  current_period_end?: string | null;
  purchase_kind?: string | null;
  next_charge_at?: string | null;
  created_at?: string | null;
};

const TRIAL_DURATION_MS = 5 * 24 * 60 * 60 * 1000;

const getTrialEndsAt = (subscription: SidebarSubscription | null) => {
  if (!subscription) return null;
  const status = String(subscription.status ?? "").toLowerCase();
  const isTrial = subscription.is_trial === true || status === "trialing";
  if (!isTrial) return null;

  if (subscription.trial_ends_at) return subscription.trial_ends_at;
  if (subscription.next_charge_at) return subscription.next_charge_at;
  if (subscription.current_period_end) return subscription.current_period_end;
  if (subscription.created_at && subscription.plan === "pro") {
    return new Date(new Date(subscription.created_at).getTime() + TRIAL_DURATION_MS).toISOString();
  }

  return null;
};

const SidebarNavLink = ({ item, recolhida, contador = 0 }: { item: NavItem; recolhida: boolean; contador?: number }) => {
  const { pathname, search } = useLocation();
  const conteudo = (
    <>
      <span className="velo-sidebar-nav-icon" aria-hidden="true">
        <item.Icon size={18} strokeWidth={1.5} />
        {recolhida && contador > 0 && <span className="velo-sidebar-dot" />}
      </span>
      <span className={recolhida ? "sr-only" : "velo-sidebar-link-label"}>{item.label}</span>
      {contador > 0 && (
        <span className={recolhida ? "sr-only" : "velo-sidebar-count"}>
          {recolhida ? `, ${contador} não lidas` : contador > 99 ? "99+" : contador}
        </span>
      )}
    </>
  );
  const comum = {
    title: recolhida ? item.label : undefined,
    "data-dashboard-tour": item.id,
    className: "velo-sidebar-link",
  };

  if (item.ativoNaAba) {
    const caminho = item.to.split("?")[0];
    const rota = pathname.replace(/\/+$/, "");
    const naPagina = rota === caminho || rota.startsWith(`${caminho}/`);
    const ativo = naPagina && item.ativoNaAba(new URLSearchParams(search).get("tab"));
    return (
      <li>
        <Link to={item.to} aria-current={ativo ? "page" : undefined} {...comum}>
          {conteudo}
        </Link>
      </li>
    );
  }

  return (
    <li>
      <NavLink to={item.to} end={item.end} {...comum}>
        {conteudo}
      </NavLink>
    </li>
  );
};

const DashboardSidebar = () => {
  const { user, role } = useAuth();
  const [plan, setPlan] = useState("gratis");
  const [subscription, setSubscription] = useState<SidebarSubscription | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [hasAffiliateApplication, setHasAffiliateApplication] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [recolhida, setRecolhida] = useState(lerRecolhida);
  const metadataRole = user?.app_metadata?.role ?? user?.user_metadata?.role;

  const notificacoesNaoLidas = useUnreadNotificationCount(user?.id);

  const alternarRecolhida = () => {
    const proxima = !recolhida;
    setRecolhida(proxima);
    try {
      window.localStorage.setItem(SIDEBAR_RECOLHIDA_KEY, proxima ? "1" : "0");
    } catch {
      // O botão continua funcionando quando o navegador bloqueia o armazenamento.
    }
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (target?.isContentEditable || target?.closest('[role="menu"]') || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      event.preventDefault();
      setSearchOpen(true);
    };
    const abrirBusca = () => setSearchOpen(true);
    window.addEventListener("keydown", handler);
    window.addEventListener(ABRIR_BUSCA_EVENT, abrirBusca);
    return () => {
      window.removeEventListener("keydown", handler);
      window.removeEventListener(ABRIR_BUSCA_EVENT, abrirBusca);
    };
  }, []);

  useEffect(() => {
    if (!user) return;

    let active = true;

    supabase
      .from("subscriptions")
      .select("plan,status,provider,purchase_kind,is_trial,trial_ends_at,current_period_end,next_charge_at,updated_at,created_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .then((subscriptionResult) => {
        if (!active) return;
        if (subscriptionResult.error) return;

        const subscriptions = (subscriptionResult.data ?? []) as SidebarSubscription[];
        const currentSubscription = bestAccessSubscription(subscriptions) ?? null;
        setSubscription(currentSubscription);

        setPlan(resolveAccessPlan(subscriptions));
      });

    return () => {
      active = false;
    };
  }, [user]);

  // Publica o fim do teste para o banner da Início (sem outra consulta).
  useEffect(() => {
    definirFimDoTeste(getTrialEndsAt(subscription));
  }, [subscription]);

  // O menu da conta e a barra superior compartilham a mesma leitura.
  useEffect(() => {
    definirContaNoPainel({ plano: plan, ehAdmin: isAdmin });
  }, [plan, isAdmin]);

  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      return;
    }

    const hasAdminRole = role === "admin" || metadataRole === "admin" || isAdminEmail(user.email);
    setIsAdmin(hasAdminRole);

    if (!isSupabaseEnabled) return;

    let active = true;

    const resolveAdminRole = async () => {
      const [hasRoleResult, userRole] = await Promise.allSettled([
        supabase.rpc("is_admin", { _user_id: user.id }),
        supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
      ]);

      if (!active) return;

      const roleCandidates = [role, metadataRole, isAdminEmail(user.email) ? "admin" : null];

      if (hasRoleResult.status === "fulfilled" && hasRoleResult.value.data === true) {
        roleCandidates.push("admin");
      }
      if (userRole.status === "fulfilled" && userRole.value?.data?.role) {
        roleCandidates.push(String(userRole.value.data.role));
      }

      setIsAdmin(roleCandidates.includes("admin"));
    };

    void resolveAdminRole().catch((error) => {
      console.error("[DashboardSidebar] erro ao resolver permissao admin:", error);
      if (active) setIsAdmin(hasAdminRole);
    });

    return () => {
      active = false;
    };
  }, [metadataRole, role, user]);

  // Libera o item "Afiliados" assim que existe uma solicitação enviada (ou uma
  // conta de afiliado já ativa). O evento cobre o envio feito no mesmo carregamento.
  useEffect(() => {
    if (!user?.id || !isSupabaseEnabled) {
      setHasAffiliateApplication(false);
      return;
    }

    let active = true;

    const resolveAffiliateApplication = async () => {
      const [applicationResult, affiliateResult] = await Promise.allSettled([
        supabase.from("affiliate_applications").select("agreed_terms").eq("user_id", user.id).maybeSingle(),
        supabase.from("affiliates").select("is_active").eq("user_id", user.id).maybeSingle(),
      ]);

      if (!active) return;

      const applied = applicationResult.status === "fulfilled" && applicationResult.value?.data?.agreed_terms === true;
      const isActiveAffiliate = affiliateResult.status === "fulfilled" && affiliateResult.value?.data?.is_active === true;
      setHasAffiliateApplication(applied || isActiveAffiliate);
    };

    void resolveAffiliateApplication();

    const handleApplicationSent = () => setHasAffiliateApplication(true);
    window.addEventListener(AFFILIATE_APPLICATION_EVENT, handleApplicationSent);

    return () => {
      active = false;
      window.removeEventListener(AFFILIATE_APPLICATION_EVENT, handleApplicationSent);
    };
  }, [user?.id]);

  const renderizarItem = (item: NavItem) => (
    <SidebarNavLink
      key={item.id}
      item={item}
      recolhida={recolhida}
      contador={item.id === "notificacoes" ? notificacoesNaoLidas : 0}
    />
  );
  const rotuloRecolher = recolhida ? "Expandir barra lateral" : "Recolher barra lateral";

  return (
    <aside className="velo-dashboard-sidebar" data-recolhida={recolhida}>
      <div className="velo-sidebar-cartao">
        <header className="velo-sidebar-header">
          <Link to="/dashboard" className="velo-sidebar-marca" aria-label="Velo, ir para o início">
            <img
              src="/landing/logo-96.webp"
              onError={(evento) => {
                const img = evento.currentTarget;
                if (!img.src.endsWith("/logo.png")) img.src = "/logo.png";
              }}
              alt=""
              width={22}
              height={22}
            />
            {!recolhida && <span>Velo</span>}
          </Link>
          <button
            type="button"
            className="velo-sidebar-icon-button velo-sidebar-toggle"
            aria-label={rotuloRecolher}
            aria-expanded={!recolhida}
            aria-controls="velo-sidebar-navigation"
            title={rotuloRecolher}
            onClick={alternarRecolhida}
          >
            <ArrowLeftDoubleIcon size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </header>

        <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} isAdmin={isAdmin} />

        <nav id="velo-sidebar-navigation" className="velo-sidebar-navigation" aria-label="Navegação principal">
          {SECOES.map((secao) => (
            <section key={secao.id} className="velo-sidebar-section" aria-labelledby={secao.titulo && `velo-sidebar-${secao.id}`}>
              {secao.titulo && (
                <h2 id={`velo-sidebar-${secao.id}`} className={recolhida ? "sr-only" : "velo-sidebar-section-label"}>
                  {secao.titulo}
                </h2>
              )}
              <ul className="velo-sidebar-links">
                {secao.itens
                  .filter((item) => item.id !== "projetos" || isAdmin)
                  .map(renderizarItem)}
              </ul>
            </section>
          ))}
          {!recolhida && user && <SidebarRecentAtlasChats userId={user.id} />}
        </nav>

        <footer className="velo-sidebar-pe">
          <nav aria-label="Suporte e configurações">
            <ul className="velo-sidebar-links">{ITENS_DO_PE.map(renderizarItem)}</ul>
          </nav>
          <SidebarAccountMenu
            recolhida={recolhida}
            mostrarAfiliados={isAdmin || hasAffiliateApplication}
            mostrarLojas={isAdmin}
          />
        </footer>
      </div>
    </aside>
  );
};

export default DashboardSidebar;
