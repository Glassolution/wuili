import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { keepPreviousData, useQuery, type QueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  BadgeCheck,
  ChevronRight,
  CircleCheck,
  Copy,
  EllipsisVertical,
  ListFilter,
  RefreshCw,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { useAdminPolling } from "@/components/admin/adminLayoutContext";
import { useAdminAba } from "@/lib/adminAbas";
import { AdminUserDetailModal } from "@/components/admin/AdminUserDetailModal";
import { supabase } from "@/integrations/supabase/client";
import { AdminPageLoading } from "@/components/admin/AdminPageLoading";
import { montarCsvDeUsuarios, paginasVisiveis } from "@/lib/adminUsuarios";
import "@/styles/admin-usuarios.css";

type AdminUserRow = {
  user_id: string;
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  plan: string | null;
  subscription_status: string | null;
  segment: "ativos" | "risco" | "vencida" | "sem_plano";
  created_at: string;
  ml_connected: boolean;
  orders_count: number;
  last_seen_at?: string | null;
};

const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const isOnline = (lastSeenAt?: string | null) => {
  if (!lastSeenAt) return false;
  const t = new Date(lastSeenAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < ONLINE_WINDOW_MS;
};

type UserStatusFilter = "ativos" | "risco" | "vencida" | "sem_plano" | "todos";
const statusFilters: Array<{ key: UserStatusFilter; label: string; titulo: string; dica: string }> = [
  { key: "ativos", label: "Ativos", titulo: "Usuários ativos", dica: "Assinatura ativa (inclui os em risco)" },
  { key: "risco", label: "Em risco", titulo: "Usuários em risco", dica: "Pagam, mas a conexão com o Mercado Livre caiu" },
  { key: "vencida", label: "Assinatura vencida", titulo: "Assinatura vencida", dica: "A assinatura passou do prazo" },
  { key: "sem_plano", label: "Sem plano", titulo: "Usuários sem plano", dica: "Sem plano ativo" },
  { key: "todos", label: "Todos", titulo: "Todos os usuários", dica: "Todas as contas criadas" },
];
type UserPage = { users: AdminUserRow[]; total: number; page: number; size: number };
type UserCounts = Record<UserStatusFilter | "online", number>;
const fetchAdminUsers = async (page = 1, size = 25, search = "", tab: UserStatusFilter = "ativos"): Promise<UserPage> => {
  const { data, error } = await supabase.functions.invoke("admin-users", { body: { page, size, search, tab } });
  if (error || data?.error) throw new Error(data?.error || error?.message || "Não foi possível carregar usuários.");
  return data as UserPage;
};
const fetchCounts = async (): Promise<UserCounts> => {
  const { data, error } = await supabase.functions.invoke("admin-users", { body: { action: "counts" } });
  if (error || data?.error) throw new Error(data?.error || error?.message || "Não foi possível carregar contadores.");
  return data as UserCounts;
};

const formatDate = (value?: string | null) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" })
    .format(date)
    .replace(/ de /g, " ")
    .replace(".", "");
};

const relativeTime = (value: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const days = Math.floor(diff / 86400000);
  if (days < 1) return "hoje";
  if (days === 1) return "1 dia atrás";
  if (days < 30) return `${days} dias atrás`;
  const months = Math.floor(days / 30);
  if (months === 1) return "1 mês atrás";
  if (months < 12) return `${months} meses atrás`;
  const years = Math.floor(months / 12);
  return years === 1 ? "1 ano atrás" : `${years} anos atrás`;
};

const NOMES_DOS_PLANOS: Record<string, string> = {
  base: "Base",
  business: "Business",
  pro: "Pro",
  plus: "Plus",
  trial: "Trial",
};

/** Nome do plano, ou nada para quem não tem um. */
const formatPlan = (plan?: string | null) => {
  const n = (plan ?? "").toLowerCase();
  if (!n || ["free", "gratis", "gratuito", "none"].includes(n)) return null;
  return NOMES_DOS_PLANOS[n] ?? n.charAt(0).toUpperCase() + n.slice(1);
};

const getInitials = (name?: string | null, email?: string | null) => {
  const source = name || email || "Velo";
  return source
    .split(/[\s._@-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
};

type Etiqueta = { label: string; cor: "verde" | "azul" | "roxo" | "ambar" | "vermelho" | "cinza"; dica: string };

/** O que a conta tem: situação da assinatura, plano e Mercado Livre. */
const etiquetasDe = (u: AdminUserRow): Etiqueta[] => {
  const lista: Etiqueta[] = [];
  if (u.segment === "ativos") lista.push({ label: "Ativo", cor: "verde", dica: "Assinatura ativa." });
  else if (u.segment === "risco") {
    lista.push({ label: "Em risco", cor: "ambar", dica: "Paga, mas a conexão com o Mercado Livre caiu: não consegue publicar nem sincronizar até reconectar." });
  } else if (u.segment === "vencida") {
    lista.push({ label: "Assinatura vencida", cor: "vermelho", dica: "A assinatura passou do prazo e não foi renovada." });
  } else lista.push({ label: "Sem plano", cor: "cinza", dica: "Não tem plano ativo." });
  const plano = u.segment === "sem_plano" ? null : formatPlan(u.plan);
  if (plano) lista.push({ label: plano, cor: "azul", dica: `Plano ${plano}.` });
  if (u.ml_connected) lista.push({ label: "Mercado Livre", cor: "roxo", dica: "Conta do Mercado Livre ligada à Velo." });
  return lista;
};

const PAGE_SIZE_OPTIONS = [10, 25, 50];

export const prefetchAdminData = (queryClient: QueryClient) =>
  queryClient.prefetchQuery({ queryKey: ["admin-users-page", 1, 25, "", "ativos"], queryFn: () => fetchAdminUsers(), staleTime: 30_000 });

const AdminUsersPage = () => {
  const polling = useAdminPolling(60_000);
  const { user, loading } = useAuth();
  const [search, setSearch] = useState("");
  const [filter, trocarFiltro] = useAdminAba<UserStatusFilter>(["ativos", "risco", "vencida", "sem_plano", "todos"]);
  const [view, setView] = useState<"list" | "grid">("list");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  // marcados com a caixinha; continuam marcados ao trocar de página
  const [marcados, setMarcados] = useState<Map<string, AdminUserRow>>(new Map());
  const [recado, setRecado] = useState<string | null>(null);
  // o filtro também troca pela sidebar: volta à página 1 e desmarca todos
  const [filtroAnterior, setFiltroAnterior] = useState(filter);
  if (filter !== filtroAnterior) {
    setFiltroAnterior(filter);
    setPage(1);
    setMarcados(new Map());
  }
  const folha = useRef<HTMLDivElement>(null);

  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    if (!recado) return;
    const timer = setTimeout(() => setRecado(null), 4_000);
    return () => clearTimeout(timer);
  }, [recado]);

  const { data, isLoading, isError, error, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: ["admin-users-page", page, pageSize, debouncedSearch, filter],
    queryFn: () => fetchAdminUsers(page, pageSize, debouncedSearch, filter),
    enabled: !!user?.id,
    staleTime: 30_000,
    refetchInterval: polling,
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: ["admin-users-counts"], queryFn: fetchCounts, enabled: !!user?.id,
    staleTime: 120_000, refetchInterval: polling ? 120_000 : false,
  });

  if (loading) return <AdminPageLoading message="Carregando usuários..." />;
  if (!user) return <Navigate to="/login" replace />;

  const rows = data?.users ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  const currentPage = Math.min(page, totalPages);
  const total = isPlaceholderData || isError ? undefined : data?.total;
  const online = counts.data?.online;
  const adminName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "Administrador";
  const adminPhoto = user.user_metadata?.avatar_url as string | undefined;

  const marcadosNaPagina = rows.filter((row) => marcados.has(row.user_id)).length;
  const marcar = (lista: AdminUserRow[], valor: boolean) =>
    setMarcados((atual) => {
      const novo = new Map(atual);
      lista.forEach((row) => (valor ? novo.set(row.user_id, row) : novo.delete(row.user_id)));
      return novo;
    });

  const copiar = async (texto: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setRecado(aviso);
    } catch {
      setRecado("O navegador não deixou copiar");
    }
  };
  const copiarEmails = () => {
    const emails = [...marcados.values()].map((row) => row.email).filter(Boolean);
    void copiar(emails.join(", "), emails.length === 1 ? "E-mail copiado" : `${emails.length} e-mails copiados`);
  };
  const baixarPlanilha = () => {
    const csv = montarCsvDeUsuarios(
      [...marcados.values()].map((row) => ({
        nome: row.name ?? "",
        email: row.email ?? "",
        acesso: etiquetasDe(row).map((item) => item.label).join(", "),
        ultimoAcesso: row.last_seen_at ? formatDate(row.last_seen_at) : "",
        cadastro: formatDate(row.created_at),
      })),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "usuarios-velo.csv";
    link.click();
    URL.revokeObjectURL(url);
    setRecado("Planilha baixada");
  };

  const unico = marcados.size === 1 ? [...marcados.values()][0] : null;

  return (
    <AdminShell active="users" userId={user.id} title="Usuários" fullBleed>
      <div className="us" ref={folha} data-admin-native>
        <div className="us-corpo">
          <div className="us-topo">
            <nav className="us-caminho" aria-label="Você está em">
              <Link to="/admin/painel" aria-label="Visão geral">
                <img src="/logo.png" alt="" />
              </Link>
              <ChevronRight size={14} aria-hidden="true" />
              <Link to="/admin/painel">Velo</Link>
              <ChevronRight size={14} aria-hidden="true" />
              <span aria-current="page">Usuários</span>
            </nav>
            <div className="us-conta" title={adminName}>
              <span className="us-foto">
                {adminPhoto ? <img src={adminPhoto} alt="" /> : getInitials(adminName)}
                <BadgeCheck className="us-selo" size={15} aria-hidden="true" />
              </span>
              <span>{adminName}</span>
            </div>
          </div>

          <h1>Usuários</h1>
          <p className="us-sub">
            Veja quem usa a Velo, o plano e o acesso de cada conta.
            {typeof online === "number" ? ` ${online.toLocaleString("pt-BR")} online agora.` : ""}
          </p>

          <div className="us-barra">
            <h2>
              {statusFilters.find((item) => item.key === filter)?.titulo}{" "}
              <span>{total?.toLocaleString("pt-BR") ?? "—"}</span>
            </h2>
            <div className="us-ferramentas">
              <div className="us-busca">
                <Search size={16} strokeWidth={1.8} aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar"
                  aria-label="Buscar usuário por nome ou e-mail"
                />
              </div>
              <Menu
                classe="us-botao"
                rotulo="Filtros"
                gatilho={<><ListFilter size={15} strokeWidth={1.8} aria-hidden="true" /> Filtros</>}
              >
                {(fechar) => (
                  <>
                    <p>Situação</p>
                    {statusFilters.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className="us-menu-item"
                        aria-pressed={filter === item.key}
                        title={item.dica}
                        onClick={() => { trocarFiltro(item.key); fechar(); }}
                      >
                        <span>{item.label}</span>
                        <span>{counts.data?.[item.key]?.toLocaleString("pt-BR") ?? "—"}</span>
                      </button>
                    ))}
                    <p>Exibir como</p>
                    <div className="us-opcoes">
                      <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>Lista</button>
                      <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>Grade</button>
                    </div>
                    <p>Usuários por página</p>
                    <div className="us-opcoes">
                      {PAGE_SIZE_OPTIONS.map((n) => (
                        <button key={n} type="button" aria-pressed={pageSize === n} onClick={() => { setPageSize(n); setPage(1); }}>
                          {n}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </Menu>
              <button
                type="button"
                className="us-botao"
                data-cheio
                disabled={isFetching}
                aria-label="Atualizar usuários"
                onClick={() => { void refetch(); void counts.refetch(); }}
              >
                <RefreshCw size={15} aria-hidden="true" className={isFetching ? "animate-spin" : undefined} />
                <span>Atualizar</span>
              </button>
            </div>
          </div>

          {isError ? (
            <div className="us-vazio" role="alert">
              <strong>Não foi possível carregar os usuários.</strong>
              <span title={error instanceof Error ? error.message : undefined}>Tente de novo. Se continuar, saia e entre outra vez na sua conta.</span>
              <button type="button" className="us-botao" onClick={() => void refetch()}>Tentar de novo</button>
            </div>
          ) : !isLoading && rows.length === 0 ? (
            <div className="us-vazio">
              <strong>Nenhum usuário encontrado.</strong>
              <span>{debouncedSearch ? "Confira a busca ou troque o filtro." : "Troque o filtro para ver outras contas."}</span>
            </div>
          ) : view === "grid" && !isLoading ? (
            <div className="us-grade" data-velha={isPlaceholderData || undefined}>
              {rows.map((row) => (
                <button key={row.user_id} type="button" className="us-cartao" onClick={() => setSelectedUserId(row.user_id)}>
                  <Pessoa user={row} />
                  <Etiquetas user={row} />
                  <span className="us-email">Cadastro em {formatDate(row.created_at)}</span>
                </button>
              ))}
            </div>
          ) : (
            <table className="us-tabela" data-velha={isPlaceholderData || undefined} aria-busy={isLoading || isPlaceholderData}>
              <thead>
                <tr>
                  <th className="us-col-caixa">
                    <input
                      type="checkbox"
                      className="us-caixa"
                      aria-label="Marcar todos desta página"
                      disabled={rows.length === 0}
                      checked={rows.length > 0 && marcadosNaPagina === rows.length}
                      ref={(el) => { if (el) el.indeterminate = marcadosNaPagina > 0 && marcadosNaPagina < rows.length; }}
                      onChange={(event) => marcar(rows, event.target.checked)}
                    />
                  </th>
                  <th>Usuário</th>
                  <th className="us-col-acesso">Acesso</th>
                  <th className="us-col-data us-col-ultimo">Último acesso</th>
                  <th className="us-col-data" aria-sort="descending">
                    Cadastro
                    <ArrowDown size={13} aria-hidden="true" />
                  </th>
                  <th className="us-col-menu"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {isLoading
                  ? Array.from({ length: 8 }, (_, i) => (
                      <tr key={i}>
                        <td className="us-col-caixa" />
                        <td><span className="us-osso" style={{ width: "60%" }} /></td>
                        <td className="us-col-acesso"><span className="us-osso" style={{ width: "70%" }} /></td>
                        <td className="us-col-data us-col-ultimo"><span className="us-osso" /></td>
                        <td className="us-col-data"><span className="us-osso" /></td>
                        <td className="us-col-menu" />
                      </tr>
                    ))
                  : rows.map((row) => (
                      <UserRow
                        key={row.user_id}
                        user={row}
                        marcada={marcados.has(row.user_id)}
                        onMarcar={(valor) => marcar([row], valor)}
                        onAbrir={() => setSelectedUserId(row.user_id)}
                        onCopiar={(texto, aviso) => void copiar(texto, aviso)}
                      />
                    ))}
              </tbody>
            </table>
          )}

          {!isError && totalPages > 1 ? (
            <nav className="us-paginas" aria-label="Páginas">
              {paginasVisiveis(currentPage, totalPages).map((item, i) =>
                item === "…" ? (
                  <span key={`pulo-${i}`} aria-hidden="true">…</span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-label={`Página ${item}`}
                    aria-current={item === currentPage ? "page" : undefined}
                    onClick={() => { setPage(item); folha.current?.scrollIntoView(); }}
                  >
                    {item.toLocaleString("pt-BR")}
                  </button>
                ),
              )}
            </nav>
          ) : null}
        </div>
      </div>

      {recado || marcados.size > 0 ? (
        <div className="us-aviso" role="status" data-admin-native>
          <span className="us-aviso-selo"><CircleCheck size={16} aria-hidden="true" /></span>
          <div className="min-w-0">
            <strong>
              {recado ?? (unico ? `“${unico.name || unico.email || "Sem nome"}” selecionado` : `${marcados.size} usuários selecionados`)}
            </strong>
            {marcados.size > 0 ? (
              <div className="us-aviso-acoes">
                {unico ? <button type="button" onClick={() => setSelectedUserId(unico.user_id)}>Ver perfil</button> : null}
                <button type="button" onClick={copiarEmails}>{unico ? "Copiar e-mail" : "Copiar e-mails"}</button>
                <button type="button" onClick={baixarPlanilha}>Baixar planilha</button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            className="us-aviso-fechar"
            aria-label={marcados.size > 0 ? "Desmarcar todos" : "Fechar aviso"}
            onClick={() => { setRecado(null); setMarcados(new Map()); }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <AdminUserDetailModal userId={selectedUserId} onClose={() => setSelectedUserId(null)} />
    </AdminShell>
  );
};

/** Botão com menu: fecha ao clicar fora ou apertar Esc. */
const Menu = ({
  classe,
  rotulo,
  gatilho,
  curto,
  children,
}: {
  classe: string;
  rotulo: string;
  gatilho: ReactNode;
  curto?: boolean;
  children: (fechar: () => void) => ReactNode;
}) => {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (event: MouseEvent) => {
      if (!raiz.current?.contains(event.target as Node)) setAberto(false);
    };
    const tecla = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);
  return (
    <div className="us-menu-raiz" ref={raiz}>
      <button ref={botao} type="button" className={classe} aria-label={rotulo} aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        {gatilho}
      </button>
      {aberto ? <div className="us-menu" data-curto={curto || undefined}>{children(() => setAberto(false))}</div> : null}
    </div>
  );
};

const Pessoa = ({ user, onAbrir }: { user: AdminUserRow; onAbrir?: () => void }) => (
  <span className="us-pessoa">
    <span className="us-foto" aria-hidden="true">
      {user.avatar_url ? <img src={user.avatar_url} alt="" loading="lazy" /> : getInitials(user.name, user.email)}
      {isOnline(user.last_seen_at) ? <span className="us-foto-online" /> : null}
    </span>
    <span className="min-w-0">
      {onAbrir ? (
        <button type="button" className="us-nome" onClick={(event) => { event.stopPropagation(); onAbrir(); }}>
          {user.name || "Sem nome"}
        </button>
      ) : (
        <span className="us-nome">{user.name || "Sem nome"}</span>
      )}
      <span className="us-email" title={user.email ?? undefined}>{user.email || "—"}</span>
      {onAbrir ? <Etiquetas user={user} estreito /> : null}
    </span>
  </span>
);

const Etiquetas = ({ user, estreito }: { user: AdminUserRow; estreito?: boolean }) => (
  <span className={estreito ? "us-etiquetas us-so-estreito" : "us-etiquetas"}>
    {etiquetasDe(user).map((item) => (
      <span key={item.label} className="us-etiqueta" data-cor={item.cor} title={item.dica}>{item.label}</span>
    ))}
  </span>
);

const UserRow = ({
  user,
  marcada,
  onMarcar,
  onAbrir,
  onCopiar,
}: {
  user: AdminUserRow;
  marcada: boolean;
  onMarcar: (valor: boolean) => void;
  onAbrir: () => void;
  onCopiar: (texto: string, aviso: string) => void;
}) => (
  <tr data-linha data-marcada={marcada || undefined} onClick={onAbrir}>
    <td className="us-col-caixa" onClick={(event) => event.stopPropagation()}>
      <input
        type="checkbox"
        className="us-caixa"
        aria-label={`Marcar ${user.name || user.email || "usuário"}`}
        checked={marcada}
        onChange={(event) => onMarcar(event.target.checked)}
      />
    </td>
    <td><Pessoa user={user} onAbrir={onAbrir} /></td>
    <td className="us-col-acesso"><Etiquetas user={user} /></td>
    <td className="us-col-data us-col-ultimo" title={user.last_seen_at ? relativeTime(user.last_seen_at) : undefined}>
      {isOnline(user.last_seen_at) ? <span className="us-agora">Online agora</span> : formatDate(user.last_seen_at)}
    </td>
    <td className="us-col-data" title={relativeTime(user.created_at)}>{formatDate(user.created_at)}</td>
    <td className="us-col-menu" onClick={(event) => event.stopPropagation()}>
      <Menu
        classe="us-pontos"
        rotulo={`Ações de ${user.name || user.email || "usuário"}`}
        curto
        gatilho={<EllipsisVertical size={16} aria-hidden="true" />}
      >
        {(fechar) => (
          <>
            <button type="button" className="us-menu-item" onClick={() => { fechar(); onAbrir(); }}>
              <UserRound size={15} aria-hidden="true" /> Ver perfil
            </button>
            {user.email ? (
              <button type="button" className="us-menu-item" onClick={() => { fechar(); onCopiar(user.email ?? "", "E-mail copiado"); }}>
                <Copy size={15} aria-hidden="true" /> Copiar e-mail
              </button>
            ) : null}
            <button type="button" className="us-menu-item" onClick={() => { fechar(); onCopiar(user.user_id, "Código da conta copiado"); }}>
              <Copy size={15} aria-hidden="true" /> Copiar código
            </button>
          </>
        )}
      </Menu>
    </td>
  </tr>
);

export default AdminUsersPage;
