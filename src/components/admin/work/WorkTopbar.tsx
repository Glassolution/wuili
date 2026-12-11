import type { ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ChevronsRight, Clock3, FileText, Lock, Megaphone, MessageSquareText, Moon, Search, SquareCheck, StickyNote, Sun } from "lucide-react";
import type { AdminTheme } from "@/components/admin/AdminShell";
import { NavHomeIcon } from "@/components/admin/AdminNavIcons";
import { NOTE_UNTITLED, WORK_ROOT, relativeTime, useWorkMeetings, useWorkNotes, useWorkTasks, useWorkUpdates } from "@/lib/adminWork";

/** chip: etiqueta ao lado da trilha (ex.: "Privada"), sem a barra antes */
type Crumb = { label: string; to?: string; icon: ReactNode; chip?: boolean };

const ICON = { size: 15, strokeWidth: 1.5, absoluteStrokeWidth: true } as const;

/**
 * Barra de cima do Work: trilha (Work / Reuniões / Semanal…) à esquerda e,
 * à direita, quando aquilo mudou pela última vez e os atalhos.
 */
export const WorkTopbar = ({
  theme,
  onToggleTheme,
  onOpenSearch,
  bell,
  sidebarOpen,
  onOpenSidebar,
}: {
  theme: AdminTheme;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  bell: ReactNode;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
}) => {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const { data: meetings } = useWorkMeetings();
  const { data: tasks } = useWorkTasks();
  const { data: updates } = useWorkUpdates();
  const { data: notes } = useWorkNotes();

  const home: Crumb = {
    label: "Início",
    to: WORK_ROOT,
    icon: (
      <span className="nt-tile" data-tile="orange">
        <NavHomeIcon aria-hidden="true" size={11} />
      </span>
    ),
  };
  const crumbs: Crumb[] = [home];
  let changedAt: string | undefined;

  if (pathname.startsWith(`${WORK_ROOT}/tarefas`)) {
    crumbs.push({ label: "Tarefas", to: `${WORK_ROOT}/tarefas`, icon: <SquareCheck aria-hidden="true" {...ICON} /> });
    changedAt = tasks?.[0]?.updated_at;
  } else if (pathname.startsWith(`${WORK_ROOT}/reunioes`)) {
    crumbs.push({ label: "Reuniões", to: `${WORK_ROOT}/reunioes`, icon: <StickyNote aria-hidden="true" {...ICON} /> });
    const meeting = meetings?.find((item) => item.id === params.get("id"));
    if (meeting) {
      crumbs.push({ label: meeting.title, icon: <MessageSquareText aria-hidden="true" {...ICON} /> });
      changedAt = meeting.updated_at;
    } else {
      changedAt = [...(meetings ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]?.updated_at;
    }
  } else if (pathname.startsWith(`${WORK_ROOT}/notas`)) {
    // nota privada: a trilha é só o nome dela, com o cadeado, como no Notion
    const note = notes?.find((item) => item.id === params.get("id"));
    crumbs.length = 0;
    if (note) {
      crumbs.push({
        label: note.title || NOTE_UNTITLED,
        icon: <FileText aria-hidden="true" {...ICON} />,
      });
      crumbs.push({ label: "Privada", icon: <Lock aria-hidden="true" size={12} strokeWidth={1.75} />, chip: true });
      changedAt = note.updated_at;
    } else {
      crumbs.push(home, { label: "Workspace", icon: <FileText aria-hidden="true" {...ICON} /> });
    }
  } else if (pathname.startsWith(`${WORK_ROOT}/atualizacoes`)) {
    crumbs.push({ label: "Atualizações", to: `${WORK_ROOT}/atualizacoes`, icon: <Megaphone aria-hidden="true" {...ICON} /> });
    changedAt = updates?.[0]?.created_at;
  } else {
    changedAt = [tasks?.[0]?.updated_at, updates?.[0]?.created_at].filter(Boolean).sort().pop();
  }

  const last = crumbs.map((crumb) => !crumb.chip).lastIndexOf(true);

  return (
    <header data-admin-native="" className="nt-top">
      {!sidebarOpen ? (
        <button type="button" className="nt-icon-btn" onClick={onOpenSidebar} aria-label="Abrir a barra lateral" title="Abrir a barra lateral">
          <ChevronsRight aria-hidden="true" size={18} strokeWidth={1.5} />
        </button>
      ) : null}
      <nav aria-label="Você está em" className="nt-crumbs">
        <ol>
          {crumbs.map((crumb, index) => (
            <li key={`${crumb.label}-${index}`} data-chip={crumb.chip || undefined}>
              {index > 0 && !crumb.chip ? (
                <span className="nt-crumb-sep" aria-hidden="true">
                  /
                </span>
              ) : null}
              {crumb.to && index !== last ? (
                <Link to={crumb.to} className="nt-crumb">
                  {crumb.icon}
                  <span>{crumb.label}</span>
                </Link>
              ) : (
                <span className="nt-crumb" aria-current={index === last ? "page" : undefined}>
                  {crumb.icon}
                  <span>{crumb.label}</span>
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <div className="nt-top-right">
        {changedAt ? <span className="nt-top-edited">Editado {relativeTime(changedAt)}</span> : null}
        <button type="button" className="nt-icon-btn" onClick={onOpenSearch} aria-label="Buscar" title="Buscar (⌘K)">
          <Search aria-hidden="true" size={18} strokeWidth={1.5} />
        </button>
        <Link to={`${WORK_ROOT}/atualizacoes`} className="nt-icon-btn" aria-label="Atualizações" title="Atualizações">
          <MessageSquareText aria-hidden="true" size={18} strokeWidth={1.5} />
        </Link>
        <Link to={`${WORK_ROOT}/reunioes`} className="nt-icon-btn" aria-label="Reuniões" title="Reuniões">
          <Clock3 aria-hidden="true" size={18} strokeWidth={1.5} />
        </Link>
        <span className="nt-top-bell">{bell}</span>
        <button
          type="button"
          className="nt-icon-btn"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Mudar para a aparência clara" : "Mudar para a aparência noturna"}
        >
          {theme === "dark" ? <Sun aria-hidden="true" size={18} strokeWidth={1.5} /> : <Moon aria-hidden="true" size={18} strokeWidth={1.5} />}
        </button>
      </div>
    </header>
  );
};

export default WorkTopbar;
