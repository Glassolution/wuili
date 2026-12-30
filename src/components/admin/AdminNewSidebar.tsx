import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  CaretDown,
  ClockCounterClockwise,
  Lightning,
  MagnifyingGlass,
  Moon,
  Question,
  SignOut,
  Sun,
  UserCircle,
} from "@phosphor-icons/react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useUnreadSupportTickets } from "@/hooks/useUnreadSupportTickets";
import { preloadAdminPage } from "@/pages/admin/adminPages";
import { saveAdminPanelStyle } from "@/lib/adminPanelStyle";
import { veloToast } from "@/components/ui/velo-toast";
import { AdminNotificationsBell } from "@/components/admin/AdminSaleNotifications";
import { IconePainel } from "@/components/admin/AdminSidebarIcons";
import type { AdminTheme } from "@/components/admin/AdminShell";
import {
  ADMIN_AREAS,
  AREAS_PRINCIPAIS,
  areaDaRota,
  diaEmBelem,
  itemAberto,
  itensDaSecao,
  linkDoItem,
  secoesVisiveis,
  type AdminArea,
  type AdminContador,
  type AdminItem,
  type AdminSecao,
} from "@/components/admin/adminAreas";

const RAIL_STORAGE_KEY = "velo:admin-nav-rail";
const CLOSED_STORAGE_KEY = "velo:admin-nav-secoes-fechadas";

const CONTADOR_LABEL: Record<AdminContador, string> = {
  naoLidos: "não lidos",
  reembolsos: "esperando análise",
  contasNovas: "contas novas hoje",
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

const readClosedSections = () => {
  try {
    const parsed: unknown = JSON.parse(readStorage(CLOSED_STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
};

const limitar = (value: number) => (value > 99 ? "99+" : value);

/** Cartão do pé: quanto falta para o dia do painel virar, no horário de Belém. */
const CartaoDoDia = () => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const { porcento, faltam } = diaEmBelem(now);
  return (
    <div className="sb-dia">
      <div className="sb-dia-topo">
        <span className="sb-dia-marca" aria-hidden="true">
          <Lightning weight="fill" />
        </span>
        <p>Hoje acaba em {faltam}</p>
      </div>
      <div className="sb-dia-barra" aria-hidden="true">
        <span style={{ width: `${porcento}%` }} />
      </div>
      <div className="sb-dia-pe">
        <span>Horário de Belém</span>
        <Link to="/admin/vendas">Ver vendas</Link>
      </div>
    </div>
  );
};

/**
 * Sidebar do admin em duas colunas. Na esquerda, só ícones: as áreas (as
 * principais acima do tracinho). Na direita, o que existe dentro da área
 * aberta. O conteúdo das duas vem de `adminAreas.ts`. Recolhida, fica só a
 * coluna de ícones; áreas com `recolhida` (Suporte) sempre abrem assim.
 */
export const AdminNewSidebar = ({
  theme,
  onToggleTheme,
  onOpenSearch,
}: {
  theme: AdminTheme;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
}) => {
  const { pathname, search } = useLocation();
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
  const contadores: Record<AdminContador, number> = {
    naoLidos: unreadTickets,
    reembolsos: pendingRefunds,
    contasNovas: newUsersToday,
  };

  const [railGeral, setRailGeral] = useState(() => readStorage(RAIL_STORAGE_KEY) === "1");
  // nas áreas que abrem recolhidas, abrir a coluna vale só até sair da área
  const [abertaNaArea, setAbertaNaArea] = useState(false);
  const [closed, setClosed] = useState(readClosedSections);
  // item com seta: abre ao entrar na tela dele; clicar de novo fecha
  const [dobrado, setDobrado] = useState(false);
  useEffect(() => setDobrado(false), [pathname]);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  const area = areaDaRota(pathname);
  const rail = area.recolhida ? !abertaNaArea : railGeral;
  useEffect(() => setAbertaNaArea(false), [area.id]);
  const aba = new URLSearchParams(search).get("aba");
  const aberto = (item: AdminItem) => itemAberto(item, pathname, aba);
  const secaoAberta = area.secoes.find((secao) => itensDaSecao(secao).some(aberto));
  const paginaAberta = area.secoes.flatMap(itensDaSecao).find((item) => !item.aba && aberto(item));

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

  const changeClosed = (change: (next: Set<string>) => void) =>
    setClosed((current) => {
      const next = new Set(current);
      change(next);
      writeStorage(CLOSED_STORAGE_KEY, JSON.stringify([...next]));
      return next;
    });

  // ao entrar numa página, a seção dela abre sozinha
  const secaoAbertaId = secaoAberta?.id;
  useEffect(() => {
    if (secaoAbertaId) changeClosed((next) => next.delete(secaoAbertaId));
  }, [secaoAbertaId, pathname]);

  const toggleRail = () => {
    if (area.recolhida) {
      setAbertaNaArea(rail);
      return;
    }
    writeStorage(RAIL_STORAGE_KEY, rail ? "0" : "1");
    setRailGeral(!rail);
  };

  const openClassicPanel = async () => {
    if (!user) return;
    try {
      await saveAdminPanelStyle(user.id, "old");
      window.location.reload();
    } catch {
      veloToast.error("Não foi possível salvar a escolha agora.");
    }
  };

  const signOutAndLeave = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const adiantar = (path: string) => ({
    onMouseEnter: () => void preloadAdminPage(path, queryClient),
    onFocus: () => void preloadAdminPage(path, queryClient),
  });

  const renderArea = (item: AdminArea) => {
    const Icon = item.icon;
    const primeiro = item.secoes[0].itens[0];
    const pendentes = item.contador ? contadores[item.contador] : 0;
    const ativa = item.id === area.id;
    return (
      <li key={item.id}>
        <Link
          to={linkDoItem(primeiro)}
          className="sb-area"
          data-active={ativa || undefined}
          data-dica={item.label}
          aria-current={ativa ? "true" : undefined}
          aria-label={pendentes > 0 && item.contador ? `${item.label}: ${pendentes} ${CONTADOR_LABEL[item.contador]}` : item.label}
          onClick={() => setAbertaNaArea(false)}
          {...adiantar(primeiro.path)}
        >
          <Icon aria-hidden="true" />
          {pendentes > 0 ? (
            <span className="sb-area-num" aria-hidden="true">
              {limitar(pendentes)}
            </span>
          ) : null}
        </Link>
      </li>
    );
  };

  const renderItem = (item: AdminItem) => {
    const Icon = item.icon;
    const numero = item.contador ? contadores[item.contador] : 0;
    const filhoAberto = !!item.filhos?.some(aberto);
    const atual = aberto(item) && !filhoAberto;
    const mostraFilhos = !item.dobra || filhoAberto || (atual && !dobrado);
    const filhos = item.filhos ? <ul className="sb-arvore">{item.filhos.map(renderItem)}</ul> : null;
    return (
      <li key={`${item.path}:${item.aba ?? ""}`}>
        <Link
          to={linkDoItem(item)}
          className="sb-item"
          aria-current={atual ? "page" : undefined}
          data-pai={filhoAberto || undefined}
          data-cor={item.cor}
          aria-expanded={item.dobra ? mostraFilhos : undefined}
          onClick={(event) => {
            if (!item.dobra || !atual || event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault(); // já está na tela: o clique só abre ou fecha a seta
            setDobrado(!dobrado);
          }}
          {...adiantar(item.path)}
        >
          <Icon aria-hidden="true" />
          <span className="sb-item-nome">{item.label}</span>
          {item.contador && numero > 0 ? (
            <span className="sb-num" aria-label={`${numero} ${CONTADOR_LABEL[item.contador]}`}>
              {limitar(numero)}
            </span>
          ) : null}
          {item.dobra ? (
            <span className="sb-seta" data-open={mostraFilhos || undefined} aria-hidden="true">
              <CaretDown weight="bold" />
            </span>
          ) : null}
        </Link>
        {item.dobra ? (
          <AnimatePresence initial={false}>
            {mostraFilhos ? (
              <motion.div
                key="filhos"
                className="overflow-hidden"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {filhos}
              </motion.div>
            ) : null}
          </AnimatePresence>
        ) : (
          filhos
        )}
      </li>
    );
  };

  const renderSecao = (secao: AdminSecao) => {
    if (!secao.titulo) {
      return (
        <section key={secao.id} className="sb-secao" aria-label={area.label}>
          <ul>{secao.itens.map(renderItem)}</ul>
        </section>
      );
    }
    const open = !closed.has(secao.id);
    const listId = `sb-secao-${secao.id}`;
    return (
      <section key={secao.id} className="sb-secao" aria-label={secao.titulo}>
        <button
          type="button"
          className="sb-secao-titulo"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => changeClosed((next) => void (open ? next.add(secao.id) : next.delete(secao.id)))}
        >
          <span>{secao.titulo}</span>
          <span className="sb-seta" data-open={open || undefined} aria-hidden="true">
            <CaretDown weight="bold" />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {open ? (
            <motion.ul
              key="itens"
              id={listId}
              className="overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {secao.itens.map(renderItem)}
            </motion.ul>
          ) : null}
        </AnimatePresence>
      </section>
    );
  };

  return (
    <aside className="sb hidden h-full shrink-0 md:flex" data-admin-native>
      {/* coluna da esquerda: áreas */}
      <nav className="sb-trilho" aria-label="Áreas do admin">
        <Link to="/admin/painel" className="sb-marca" aria-label="Velo: ir para o início do admin">
          <img src="/icones/velo-cesta-branca.png" alt="" width={20} height={20} />
        </Link>
        <ul className="sb-areas">{ADMIN_AREAS.slice(0, AREAS_PRINCIPAIS).map(renderArea)}</ul>
        <span className="sb-traco" aria-hidden="true" />
        <ul className="sb-areas">{ADMIN_AREAS.slice(AREAS_PRINCIPAIS).map(renderArea)}</ul>

        <div className="sb-pe">
          {rail ? (
            <button type="button" className="sb-area" onClick={toggleRail} aria-label="Abrir o menu ao lado" data-dica="Abrir o menu">
              <IconePainel aria-hidden="true" />
            </button>
          ) : null}
          <Link to="/ajuda" target="_blank" rel="noopener noreferrer" className="sb-area" aria-label="Ver a central de ajuda pública" data-dica="Ajuda pública">
            <Question aria-hidden="true" />
          </Link>
          <div className="sb-sino">
            <AdminNotificationsBell />
          </div>
          <div ref={accountRef} className="relative">
            <button
              type="button"
              className="sb-conta"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              aria-label="Conta do admin"
              onClick={() => setAccountOpen((open) => !open)}
            >
              <UserCircle aria-hidden="true" weight="fill" />
            </button>
            {accountOpen ? (
              <div role="menu" className="at-menu sb-conta-menu">
                <div className="px-3 pb-2 pt-1.5">
                  <p className="truncate text-[13px] font-medium text-[color:var(--at-text)]">{profileName}</p>
                  <p className="truncate text-[12px] text-[color:var(--at-text-3)]">{user?.email ?? "Administrador"}</p>
                </div>
                <button type="button" role="menuitem" className="at-menu-item" onClick={onToggleTheme}>
                  {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
                  {theme === "dark" ? "Aparência clara" : "Aparência noturna"}
                </button>
                <button type="button" role="menuitem" className="at-menu-item" onClick={() => void signOutAndLeave()}>
                  <SignOut aria-hidden="true" />
                  Sair
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </nav>

      {/* coluna da direita: o que há dentro da área */}
      <AnimatePresence initial={false}>
        {rail ? null : (
          <motion.div
            key="painel"
            className="sb-abre"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 254, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="sb-painel">
              <div className="sb-caminho">
                <Link to="/admin/painel">Velo</Link>
                <span aria-hidden="true">/</span>
                <span className="sb-caminho-atual">{paginaAberta?.label ?? area.label}</span>
              </div>

              <div className="sb-titulo">
                <h2>{area.label}</h2>
                <button type="button" onClick={toggleRail} aria-label="Recolher o menu" title="Recolher o menu">
                  <IconePainel aria-hidden="true" />
                </button>
              </div>

              <button type="button" className="sb-buscar" onClick={onOpenSearch}>
                <MagnifyingGlass aria-hidden="true" weight="bold" />
                Buscar no admin
              </button>

              <nav className="sb-rolagem" aria-label={`Dentro de ${area.label}`}>
                {secoesVisiveis(area, contadores).map(renderSecao)}
                <section className="sb-secao sb-atalhos" aria-label="Atalhos">
                  <p className="sb-secao-titulo">Atalhos</p>
                  <ul>
                    <li>
                      <Link to="/dashboard" className="sb-item">
                        <ArrowLeft aria-hidden="true" weight="bold" />
                        <span className="sb-item-nome">Voltar à Velo</span>
                      </Link>
                    </li>
                    <li>
                      <button type="button" className="sb-item" onClick={openClassicPanel}>
                        <ClockCounterClockwise aria-hidden="true" weight="bold" />
                        <span className="sb-item-nome">Painel clássico</span>
                      </button>
                    </li>
                  </ul>
                </section>
              </nav>

              <CartaoDoDia />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
};

export default AdminNewSidebar;
