import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheckBig,
  FileText,
  FileUser,
  Inbox,
  LayoutGrid,
  Library,
  ListPlus,
  LogOut,
  type LucideProps,
  Moon,
  Newspaper,
  PanelLeft,
  Plus,
  SquareCheck,
  SquarePen,
  Sun,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import type { AdminTheme } from "@/components/admin/AdminShell";
import { WorkSetupChecklist } from "@/components/admin/AdminSetupCard";
import { NavHomeFilledIcon } from "@/components/admin/AdminNavIcons";
import { VisibilityMenu } from "@/components/admin/work/NoteVisibility";
import { useCreateNote } from "@/components/admin/work/noteHooks";
import {
  NOTE_UNTITLED,
  WORK_ROOT,
  adminModeTarget,
  useWorkFavorites,
  useWorkMeetings,
  useWorkNotes,
  type WorkMeeting,
  type WorkNote,
} from "@/lib/adminWork";

const ICON: LucideProps = { size: 18, strokeWidth: 1.6, absoluteStrokeWidth: true };
/** O espaço da equipe começa aberto; guarda só quando alguém fecha. */
const TEAM_CLOSED_KEY = "velo:admin-work-equipe-fechada";
const BELEM = "America/Belem";

const readTeamClosed = () => {
  try {
    return window.localStorage.getItem(TEAM_CLOSED_KEY) === "1";
  } catch {
    return false;
  }
};

const meetingDay = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: BELEM, day: "numeric" }).format(new Date(iso));

/** "Hoje, 14:00" ou "qui, 14:00", no horário de Belém. */
const meetingHint = (iso: string) => {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: BELEM, year: "numeric", month: "2-digit", day: "2-digit" });
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: BELEM, hour: "2-digit", minute: "2-digit" }).format(date);
  if (day.format(date) === day.format(new Date())) return `Hoje, ${time}`;
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: BELEM, weekday: "short" }).format(date).replace(/\./g, "");
  return `${weekday}, ${time}`;
};

/** Fecha um menu ao clicar fora dele ou apertar Esc. */
const useOutsideClose = (open: boolean, ref: RefObject<HTMLElement>, close: () => void) => {
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, ref, close]);
};

/**
 * Sidebar do modo Work no desenho da sidebar do Notion (pedido do dono,
 * 12/12/2026): ícones no topo (fechar, Atualizações, nova nota), campo
 * "Buscar ou perguntar", abas Início / Tarefas / Reuniões, atalhos, Próximos
 * eventos (reuniões reais), Favoritos, Espaços de equipe, Workspace (notas),
 * lista de configuração e, no pé, o espaço de trabalho com o menu.
 */
export const WorkSidebar = ({
  theme,
  onToggleTheme,
  onOpenSearch,
  onCollapse,
  showSetup = true,
}: {
  theme?: AdminTheme;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onCollapse: () => void;
  /** A lista "Configure" fala dos avisos de venda, que o painel antigo não tem. */
  showSetup?: boolean;
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { data: meetings } = useWorkMeetings();
  const notes = useWorkNotes();
  const favorites = useWorkFavorites();
  // na ordem em que entraram nos favoritos; nota que sumiu (apagada ou ficou privada) sai da lista
  const favoriteNotes = (favorites.data ?? [])
    .map((id) => notes.data?.find((note) => note.id === id))
    .filter((note): note is NonNullable<typeof note> => !!note);
  const { creating: creatingNote, create: createNote } = useCreateNote();

  // de onde o menu "Privada / Pública" da nova nota abre (três botões criam nota)
  const [noteMenuFrom, setNoteMenuFrom] = useState<RefObject<HTMLElement> | null>(null);
  const composeRef = useRef<HTMLButtonElement>(null);
  const newPageRef = useRef<HTMLButtonElement>(null);
  const sectionAddRef = useRef<HTMLButtonElement>(null);

  const [teamClosed, setTeamClosed] = useState(readTeamClosed);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useRef(() => setMenuOpen(false)).current;
  useOutsideClose(menuOpen, menuRef, closeMenu);

  const here = `${location.pathname}${location.search}`;
  const isCurrent = (to: string) => (to.includes("?") ? here === to : location.pathname === to && !location.search);
  const inSection = (path: string) => location.pathname === path;

  const toggleTeam = () =>
    setTeamClosed((current) => {
      try {
        window.localStorage.setItem(TEAM_CLOSED_KEY, current ? "0" : "1");
      } catch {
        // armazenamento bloqueado: vale só nesta visita
      }
      return !current;
    });

  const now = Date.now();
  const upcoming: WorkMeeting[] = (meetings ?? [])
    .filter((meeting) => new Date(meeting.starts_at).getTime() + meeting.duration_min * 60_000 >= now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 3);

  const openNoteMenu = (from: RefObject<HTMLElement>) => setNoteMenuFrom((current) => (current === from ? null : from));

  /** Pergunta se a nota é privada ou pública, cria e abre a página dela. */
  const pickNote = (isPublic: boolean) => {
    setNoteMenuFrom(null);
    void createNote(isPublic);
  };

  const leave = () => void signOut().then(() => navigate("/login", { replace: true }));

  const content = (icon: ReactNode, label: string, hint?: string, tile?: string) => (
    <>
      <span className="nt-side-icon" data-tile={tile}>
        {icon}
      </span>
      <span className="nt-side-label">{label}</span>
      {hint ? <span className="nt-side-hint">{hint}</span> : null}
    </>
  );

  const row = (key: string, icon: ReactNode, label: string, to: string, opts: { hint?: string; tile?: string; child?: boolean } = {}) => (
    <li key={key}>
      <Link to={to} className={opts.child ? "nt-side-row nt-side-child" : "nt-side-row"} aria-current={isCurrent(to) ? "page" : undefined}>
        {content(icon, label, opts.hint, opts.tile)}
      </Link>
    </li>
  );

  const noteRow = (key: string, note: WorkNote) =>
    row(
      key,
      // pública: ícone de página com pessoa, como as compartilhadas do Notion
      note.is_public ? <FileUser aria-hidden="true" {...ICON} /> : <FileText aria-hidden="true" {...ICON} />,
      note.title || NOTE_UNTITLED,
      `${WORK_ROOT}/notas?id=${note.id}`,
    );

  const tabs = [
    { to: WORK_ROOT, label: "Início", icon: <NavHomeFilledIcon aria-hidden="true" size={16} /> },
    { to: `${WORK_ROOT}/tarefas`, label: "Tarefas", icon: <SquareCheck aria-hidden="true" {...ICON} size={17} /> },
    { to: `${WORK_ROOT}/reunioes`, label: "Reuniões", icon: <CalendarDays aria-hidden="true" {...ICON} size={17} /> },
  ];

  return (
    <aside className="nt-side hidden h-full shrink-0 flex-col md:flex" aria-label="Barra lateral do Work" data-admin-native>
      <div className="nt-side-head">
        <button type="button" className="nt-icon-btn" onClick={onCollapse} aria-label="Fechar a barra lateral" title="Fechar a barra lateral">
          <PanelLeft aria-hidden="true" {...ICON} />
        </button>
        <span className="flex-1" />
        <Link
          to={`${WORK_ROOT}/atualizacoes`}
          className="nt-icon-btn"
          aria-label="Atualizações"
          title="Atualizações"
          aria-current={inSection(`${WORK_ROOT}/atualizacoes`) ? "page" : undefined}
        >
          <Inbox aria-hidden="true" {...ICON} />
        </Link>
        <button
          ref={composeRef}
          type="button"
          className="nt-icon-btn"
          aria-label="Nova nota"
          title="Nova nota"
          aria-haspopup="menu"
          aria-expanded={noteMenuFrom === composeRef}
          disabled={creatingNote}
          onClick={() => openNoteMenu(composeRef)}
        >
          <SquarePen aria-hidden="true" {...ICON} />
        </button>
      </div>

      <div className="nt-side-search-wrap">
        <button type="button" className="nt-side-search" onClick={onOpenSearch}>
          <span>Buscar ou perguntar</span>
          <kbd>⌘K</kbd>
        </button>
      </div>

      <nav className="nt-side-tabs" aria-label="Páginas principais">
        {tabs.map((tab) => {
          const active = inSection(tab.to);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className="nt-side-tab"
              aria-current={active ? "page" : undefined}
              aria-label={active ? undefined : tab.label}
              title={active ? undefined : tab.label}
            >
              {tab.icon}
              {active ? <span>{tab.label}</span> : null}
            </Link>
          );
        })}
      </nav>

      <nav className="nt-side-scroll" aria-label="Navegação do Work">
        <ul className="nt-side-list">
          <li>
            <button
              ref={newPageRef}
              type="button"
              className="nt-side-row"
              aria-haspopup="menu"
              aria-expanded={noteMenuFrom === newPageRef}
              disabled={creatingNote}
              onClick={() => openNoteMenu(newPageRef)}
            >
              {content(<SquarePen aria-hidden="true" {...ICON} />, "Nova nota")}
            </button>
          </li>
          {row("nova-tarefa", <ListPlus aria-hidden="true" {...ICON} />, "Nova tarefa", `${WORK_ROOT}/tarefas?nova=1`)}
          {row("biblioteca", <Library aria-hidden="true" {...ICON} />, "Biblioteca", `${WORK_ROOT}/notas`)}
        </ul>

        <div className="nt-side-section">
          <span>Próximos eventos</span>
        </div>
        <ul className="nt-side-list">
          {upcoming.length > 0
            ? upcoming.map((meeting) =>
                row(
                  meeting.id,
                  <span className="nt-date-tile" aria-hidden="true">
                    {meetingDay(meeting.starts_at)}
                  </span>,
                  meeting.title,
                  `${WORK_ROOT}/reunioes?id=${meeting.id}`,
                  { hint: meetingHint(meeting.starts_at) },
                ),
              )
            : row("agendar", <CalendarPlus aria-hidden="true" {...ICON} />, "Agendar uma reunião", `${WORK_ROOT}/reunioes`, { tile: "blue-ink" })}
        </ul>

        {favoriteNotes.length > 0 ? (
          <>
            <div className="nt-side-section">
              <span>Favoritos</span>
            </div>
            <ul className="nt-side-list">{favoriteNotes.map((note) => noteRow(`fav-${note.id}`, note))}</ul>
          </>
        ) : null}

        <div className="nt-side-section">
          <span>Espaços de equipe</span>
        </div>
        <ul className="nt-side-list">
          <li>
            <button type="button" className="nt-side-row nt-side-space" aria-expanded={!teamClosed} onClick={toggleTeam}>
              <span className="nt-side-icon" data-tile="orange">
                <NavHomeFilledIcon aria-hidden="true" size={12} className="nt-side-space-mark" />
                <ChevronRight aria-hidden="true" size={14} strokeWidth={2} className="nt-side-space-caret" data-open={!teamClosed || undefined} />
              </span>
              <span className="nt-side-label">Equipe Velo</span>
            </button>
            {teamClosed ? null : (
              <ul className="nt-side-children">
                {row("tarefas", <CircleCheckBig aria-hidden="true" {...ICON} />, "Tarefas", `${WORK_ROOT}/tarefas`, { child: true, tile: "blue-ink" })}
                {row("reunioes", <CalendarDays aria-hidden="true" {...ICON} />, "Reuniões", `${WORK_ROOT}/reunioes`, { child: true, tile: "orange-ink" })}
                {row("atualizacoes", <Newspaper aria-hidden="true" {...ICON} />, "Atualizações", `${WORK_ROOT}/atualizacoes`, { child: true, tile: "red-ink" })}
              </ul>
            )}
          </li>
        </ul>

        <div className="nt-side-section">
          <span>Workspace</span>
          <button
            ref={sectionAddRef}
            type="button"
            className="nt-side-add"
            aria-label="Nova nota no Workspace"
            aria-haspopup="menu"
            aria-expanded={noteMenuFrom === sectionAddRef}
            title="Nova nota"
            disabled={creatingNote}
            onClick={() => openNoteMenu(sectionAddRef)}
          >
            <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
          </button>
        </div>
        <ul className="nt-side-list">
          {(notes.data ?? []).map((note) => noteRow(note.id, note))}
          {!notes.isLoading && (notes.data?.length ?? 0) === 0 ? <li className="nt-side-none">Nenhuma nota ainda</li> : null}
        </ul>
      </nav>

      {noteMenuFrom ? (
        <VisibilityMenu anchorRef={noteMenuFrom} title="Nova nota" onPick={pickNote} onClose={() => setNoteMenuFrom(null)} />
      ) : null}

      {showSetup ? (
        <div className="nt-side-setup">
          <WorkSetupChecklist theme={theme} onToggleTheme={onToggleTheme} onOpenSearch={onOpenSearch} />
        </div>
      ) : null}

      <div className="nt-side-foot">
        <div ref={menuRef} className="relative min-w-0 flex-1">
          <button type="button" className="nt-workspace" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>
            <span className="nt-workspace-mark" aria-hidden="true">
              V
            </span>
            <span className="nt-workspace-name">Velo Work</span>
            <ChevronDown aria-hidden="true" size={14} strokeWidth={2} className="nt-workspace-caret" />
          </button>
          {menuOpen ? (
            <div role="menu" className="nt-menu nt-menu-up">
              <p className="nt-menu-label">{user?.email ?? "Administrador"}</p>
              <button
                type="button"
                role="menuitem"
                className="nt-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  navigate(adminModeTarget("painel"));
                }}
              >
                <span className="nt-workspace-mark" data-tone="admin" aria-hidden="true">
                  V
                </span>
                <span className="flex-1">
                  Velo Admin
                  <span className="nt-menu-sub">Painel</span>
                </span>
              </button>
              <button type="button" role="menuitem" className="nt-menu-item" onClick={() => setMenuOpen(false)}>
                <span className="nt-workspace-mark" aria-hidden="true">
                  V
                </span>
                <span className="flex-1">
                  Velo Work
                  <span className="nt-menu-sub">Equipe</span>
                </span>
                <Check aria-hidden="true" size={14} strokeWidth={2} />
              </button>
              <div className="nt-menu-sep" />
              <button
                type="button"
                role="menuitem"
                className="nt-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/dashboard");
                }}
              >
                <ArrowLeft aria-hidden="true" {...ICON} size={16} />
                Voltar à Velo
              </button>
              <button
                type="button"
                role="menuitem"
                className="nt-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  leave();
                }}
              >
                <LogOut aria-hidden="true" {...ICON} size={16} />
                Sair
              </button>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="nt-icon-btn"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Usar o tema claro" : "Usar o tema noturno"}
          title="Aparência"
        >
          {theme === "dark" ? <Sun aria-hidden="true" {...ICON} /> : <Moon aria-hidden="true" {...ICON} />}
        </button>
        <button type="button" className="nt-icon-btn" onClick={() => navigate(adminModeTarget("painel"))} aria-label="Painel admin" title="Painel admin">
          <LayoutGrid aria-hidden="true" {...ICON} />
        </button>
      </div>
    </aside>
  );
};

export default WorkSidebar;
