import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ChevronsLeft,
  ChevronsUpDown,
  Clock3,
  FileText,
  FileUser,
  LayoutGrid,
  LogOut,
  type LucideIcon,
  type LucideProps,
  Plus,
  Search,
  Ellipsis,
  Settings,
  SquareCheck,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import type { AdminTheme } from "@/components/admin/AdminShell";
import { NavHomeFilledIcon, NavMeetingIcon } from "@/components/admin/AdminNavIcons";
import { VisibilityMenu } from "@/components/admin/work/NoteVisibility";
import { useCreateNote } from "@/components/admin/work/noteHooks";
import { NOTE_UNTITLED, WORK_ROOT, adminModeTarget, useWorkFavorites, useWorkMeetings, useWorkNotes } from "@/lib/adminWork";

const ICON: LucideProps = { size: 16, strokeWidth: 1.5, absoluteStrokeWidth: true };
const TREE_STORAGE_KEY = "velo:admin-work-arvore";

const readOpen = () => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(TREE_STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
};

type TreeChild = { label: string; to: string };
type TreeIcon = LucideIcon | typeof NavMeetingIcon;
const TEAM_TREES = ["tarefas", "reunioes"];

/**
 * Sidebar do modo Work, no desenho de um app de anotações: fundo cinza bem
 * claro, espaço de trabalho no topo (troca para o Painel), atalhos, a árvore
 * "Equipe" que abre como pastas, "Workspace" (suas notas privadas, como as
 * páginas privadas do Notion) e "Nova tarefa" no rodapé.
 */
export const WorkSidebar = ({
  onToggleTheme,
  onOpenSearch,
  onCollapse,
}: {
  /** o estado da aparência aparece no ícone do topo; a sidebar só troca */
  theme?: AdminTheme;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onCollapse: () => void;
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
  const [noteMenu, setNoteMenu] = useState(false);
  const noteAddRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(readOpen);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const here = `${location.pathname}${location.search}`;
  const isCurrent = (to: string) => (to.includes("?") ? here === to : location.pathname === to && !location.search);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(TREE_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // armazenamento bloqueado: vale só nesta visita
      }
      return next;
    });

  const now = Date.now();
  const nextMeetings: TreeChild[] = (meetings ?? [])
    .filter((meeting) => new Date(meeting.starts_at).getTime() + meeting.duration_min * 60_000 >= now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 5)
    .map((meeting) => ({ label: meeting.title, to: `${WORK_ROOT}/reunioes?id=${meeting.id}` }));


  /** "+" do Workspace: pergunta se a nota é privada ou pública, cria e abre a página dela. */
  const pickNote = (isPublic: boolean) => {
    setNoteMenu(false);
    void createNote(isPublic);
  };

  const anyTeamOpen = TEAM_TREES.some((id) => open.has(id));
  const toggleTeam = () =>
    setOpen((current) => {
      const next = new Set(current);
      for (const id of TEAM_TREES) {
        if (anyTeamOpen) next.delete(id);
        else next.add(id);
      }
      try {
        window.localStorage.setItem(TREE_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // armazenamento bloqueado: vale só nesta visita
      }
      return next;
    });

  const row = (key: string, icon: ReactNode, label: string, to: string | (() => void), tile?: string) => {
    const content = (
      <>
        <span className="nt-side-icon" data-tile={tile}>
          {icon}
        </span>
        <span className="nt-side-label">{label}</span>
      </>
    );
    return (
      <li key={key}>
        {typeof to === "string" ? (
          <Link to={to} className="nt-side-row" aria-current={isCurrent(to) ? "page" : undefined}>
            {content}
          </Link>
        ) : (
          <button type="button" className="nt-side-row" onClick={to}>
            {content}
          </button>
        )}
      </li>
    );
  };

  /** `to` nulo: a pasta só abre e fecha, não leva a nenhuma página. */
  const tree = (id: string, Icon: TreeIcon, label: string, to: string | null, children: TreeChild[], custom?: ReactNode) => {
    const expanded = open.has(id);
    const inner = (
      <>
        <span className="nt-side-icon">
          <Icon aria-hidden="true" {...ICON} />
        </span>
        <span className="nt-side-label">{label}</span>
      </>
    );
    return (
      <li key={id}>
        <div className="nt-side-row nt-side-tree" aria-current={to && isCurrent(to) ? "page" : undefined}>
          <button
            type="button"
            className="nt-side-caret"
            aria-label={expanded ? `Fechar ${label}` : `Abrir ${label}`}
            aria-expanded={expanded}
            onClick={() => toggle(id)}
          >
            <ChevronRight aria-hidden="true" size={12} strokeWidth={2} data-open={expanded || undefined} />
          </button>
          {to ? (
            <Link to={to} className="nt-side-tree-link">
              {inner}
            </Link>
          ) : (
            <button type="button" className="nt-side-tree-link" aria-expanded={expanded} onClick={() => toggle(id)}>
              {inner}
            </button>
          )}
        </div>
        {expanded ? (
          <ul className="nt-side-children">
            {custom ?? (children.length === 0 ? (
              <li className="nt-side-none">Nada aqui</li>
            ) : (
              children.map((child) => (
                <li key={child.to}>
                  <Link to={child.to} className="nt-side-row nt-side-child" aria-current={isCurrent(child.to) ? "page" : undefined}>
                    <span className="nt-side-icon">
                      <FileText aria-hidden="true" {...ICON} size={14} />
                    </span>
                    <span className="nt-side-label">{child.label}</span>
                  </Link>
                </li>
              ))
            ))}
          </ul>
        ) : null}
      </li>
    );
  };

  return (
    <aside className="nt-side hidden h-full shrink-0 flex-col md:flex" aria-label="Barra lateral do Work" data-admin-native>
      <div className="nt-side-head">
        <div ref={menuRef} className="relative min-w-0 flex-1">
          <button
            type="button"
            className="nt-workspace"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((value) => !value)}
          >
            <span className="nt-workspace-mark" aria-hidden="true">
              V
            </span>
            <span className="nt-workspace-name">Velo Work</span>
            <ChevronsUpDown aria-hidden="true" size={12} strokeWidth={2} className="nt-workspace-caret" />
          </button>
          {menuOpen ? (
            <div role="menu" className="nt-menu">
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
                  void signOut().then(() => navigate("/login", { replace: true }));
                }}
              >
                <LogOut aria-hidden="true" {...ICON} />
                Sair
              </button>
            </div>
          ) : null}
        </div>
        <button type="button" className="nt-icon-btn" onClick={onCollapse} aria-label="Fechar a barra lateral" title="Fechar a barra lateral">
          <ChevronsLeft aria-hidden="true" size={18} strokeWidth={1.5} />
        </button>
      </div>

      <nav className="nt-side-scroll" aria-label="Navegação do Work">
        <ul className="nt-side-list">
          {row("buscar", <Search aria-hidden="true" {...ICON} />, "Buscar", onOpenSearch)}
          {row("atualizacoes", <Clock3 aria-hidden="true" {...ICON} />, "Atualizações", `${WORK_ROOT}/atualizacoes`)}
          {row("painel", <LayoutGrid aria-hidden="true" {...ICON} />, "Painel admin", () => navigate(adminModeTarget("painel")))}
          {row("aparencia", <Settings aria-hidden="true" {...ICON} />, "Aparência", onToggleTheme)}
        </ul>

        {favoriteNotes.length > 0 ? (
          <>
            <div className="nt-side-section">
              <span>Favoritos</span>
            </div>
            <ul className="nt-side-list">
              {favoriteNotes.map((note) =>
                row(
                  `fav-${note.id}`,
                  note.is_public ? <FileUser aria-hidden="true" {...ICON} /> : <FileText aria-hidden="true" {...ICON} />,
                  note.title || NOTE_UNTITLED,
                  `${WORK_ROOT}/notas?id=${note.id}`,
                ),
              )}
            </ul>
          </>
        ) : null}

        <div className="nt-side-section">
          <span>Equipe</span>
          <span className="nt-side-actions">
            <button
              type="button"
              className="nt-side-add"
              aria-label={anyTeamOpen ? "Recolher as pastas da equipe" : "Abrir as pastas da equipe"}
              title={anyTeamOpen ? "Recolher as pastas" : "Abrir as pastas"}
              onClick={toggleTeam}
            >
              <Ellipsis aria-hidden="true" size={15} strokeWidth={2} />
            </button>
            <button type="button" className="nt-side-add" aria-label="Nova tarefa da equipe" onClick={() => navigate(`${WORK_ROOT}/tarefas?nova=1`)}>
              <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
            </button>
          </span>
        </div>
        <ul className="nt-side-list">
          {row("inicio", <NavHomeFilledIcon aria-hidden="true" size={12} />, "Início", WORK_ROOT, "orange")}
          {tree("tarefas", SquareCheck, "Tarefas", `${WORK_ROOT}/tarefas`, [
            { label: "Sem responsável", to: `${WORK_ROOT}/tarefas?filtro=sem_dono` },
            { label: "Concluídas", to: `${WORK_ROOT}/tarefas?filtro=feitas` },
          ])}
          {tree("reunioes", NavMeetingIcon, "Reuniões", `${WORK_ROOT}/reunioes`, nextMeetings)}
        </ul>

        <div className="nt-side-section">
          <span>Workspace</span>
          <button
            ref={noteAddRef}
            type="button"
            className="nt-side-add"
            aria-label="Nova nota"
            aria-haspopup="menu"
            aria-expanded={noteMenu}
            title="Nova nota"
            disabled={creatingNote}
            onClick={() => setNoteMenu((current) => !current)}
          >
            <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
          </button>
          {noteMenu ? (
            <VisibilityMenu anchorRef={noteAddRef} title="Nova nota" onPick={pickNote} onClose={() => setNoteMenu(false)} />
          ) : null}
        </div>
        <ul className="nt-side-list">
          {(notes.data ?? []).map((note) =>
            row(
              note.id,
              // pública: ícone de página com pessoa, como as compartilhadas do Notion
              note.is_public ? <FileUser aria-hidden="true" {...ICON} /> : <FileText aria-hidden="true" {...ICON} />,
              note.title || NOTE_UNTITLED,
              `${WORK_ROOT}/notas?id=${note.id}`,
            ),
          )}
          {!notes.isLoading && (notes.data?.length ?? 0) === 0
            ? row("nova-nota", <Plus aria-hidden="true" {...ICON} />, "Nova nota", () => setNoteMenu(true))
            : null}
        </ul>

        <ul className="nt-side-list nt-side-tail">
          {row("velo", <ArrowLeft aria-hidden="true" {...ICON} />, "Voltar à Velo", "/dashboard")}
          {row("sair", <LogOut aria-hidden="true" {...ICON} />, "Sair", () => void signOut().then(() => navigate("/login", { replace: true })))}
        </ul>
      </nav>

      <div className="nt-side-foot">
        <Link to={`${WORK_ROOT}/tarefas?nova=1`} className="nt-side-row nt-side-new">
          <span className="nt-side-icon">
            <Plus aria-hidden="true" size={16} strokeWidth={1.5} />
          </span>
          <span className="nt-side-label">Nova tarefa</span>
        </Link>
      </div>
    </aside>
  );
};

export default WorkSidebar;
