import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Database, Loader2, Trash2, X } from "lucide-react";
import { Tag, type TagColor } from "@/components/admin/work/WorkPage";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  TASK_PRIORITY_LABEL,
  TASK_STATUS_LABEL,
  UPDATE_KIND_LABEL,
  belemLocalToIso,
  createMeeting,
  createTask,
  createUpdate,
  deleteMeeting,
  deleteTask,
  formatDueOn,
  groupWorkPeople,
  isoToBelemLocal,
  personAccount,
  memberName,
  todayInBelem,
  updateMeeting,
  updateTask,
  workKeys,
  type WorkMeeting,
  type WorkMember,
  type WorkTask,
  type WorkTaskPriority,
  type WorkTaskStatus,
  type WorkUpdateKind,
} from "@/lib/adminWork";

/* ------------------------------------------------------------------------ */
/* Estado "a migration ainda não foi aplicada"                              */
/* ------------------------------------------------------------------------ */

export const WorkNotInstalled = () => (
  <div className="nt-callout" role="note">
    <Database aria-hidden="true" size={18} strokeWidth={1.5} className="nt-callout-icon" />
    <div>
      <p className="nt-callout-title">O modo Work ainda não está ligado no banco</p>
      <p className="nt-callout-text">
        As tabelas de reuniões, tarefas e atualizações estão na migration <code>0085_admin_work_mode.sql</code>. Assim que
        ela for aplicada, esta página passa a mostrar os dados da equipe.
      </p>
    </div>
  </div>
);

export const WorkEmpty = ({ title, text, action }: { title: string; text: string; action?: ReactNode }) => (
  <div className="nt-empty">
    <p className="nt-empty-title">{title}</p>
    <p className="nt-empty-text">{text}</p>
    {action}
  </div>
);

/* ------------------------------------------------------------------------ */
/* Janela (modal) dentro da moldura do admin, para herdar o tema            */
/* ------------------------------------------------------------------------ */

export const WorkModal = ({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<Element | null>(null);

  useEffect(() => {
    setHost(document.querySelector(".velo-admin-root") ?? document.body);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!host) return;
    const first = panelRef.current?.querySelector<HTMLElement>("input, textarea, select, button");
    first?.focus();
  }, [host]);

  if (!host) return null;
  return createPortal(
    <div className="wk-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="wk-modal">
        <header className="wk-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="wk-icon-btn" onClick={onClose} aria-label="Fechar">
            <X aria-hidden="true" size={16} strokeWidth={1.5} absoluteStrokeWidth />
          </button>
        </header>
        <div className="wk-modal-body">{children}</div>
        {footer ? <footer className="wk-modal-foot">{footer}</footer> : null}
      </div>
    </div>,
    host,
  );
};

/* ------------------------------------------------------------------------ */
/* Pedaços pequenos                                                          */
/* ------------------------------------------------------------------------ */

const PRIORITY_COLOR: Record<WorkTaskPriority, TagColor> = { alta: "red", normal: "yellow", baixa: "gray" };
const STATUS_COLOR: Record<WorkTaskStatus, TagColor> = { a_fazer: "gray", fazendo: "blue", feito: "green" };
const KIND_COLOR: Record<WorkUpdateKind, TagColor> = {
  atualizacao: "gray",
  decisao: "purple",
  bloqueio: "red",
  conquista: "green",
};

export const PriorityTag = ({ priority }: { priority: WorkTaskPriority }) => (
  <Tag color={PRIORITY_COLOR[priority]}>
    <span className="sr-only">Prioridade </span>
    {TASK_PRIORITY_LABEL[priority]}
  </Tag>
);

export const StatusTag = ({ status }: { status: WorkTaskStatus }) => (
  <Tag color={STATUS_COLOR[status]}>
    <span className="nt-tag-dot" aria-hidden="true" />
    {TASK_STATUS_LABEL[status]}
  </Tag>
);

/** Avatar redondo com a inicial, como nas propriedades de pessoa. */
export const PersonAvatar = ({ name }: { name: string }) => (
  <span className="nt-avatar" aria-hidden="true">
    {(name.trim()[0] ?? "?").toUpperCase()}
  </span>
);

export const DueChip = ({ task }: { task: WorkTask }) => {
  if (!task.due_on) return null;
  const today = todayInBelem();
  const late = task.status !== "feito" && task.due_on < today;
  const isToday = task.due_on === today;
  return (
    <span className="nt-due" data-tone={late ? "bad" : isToday ? "warn" : undefined}>
      <CalendarDays aria-hidden="true" size={12} strokeWidth={1.5} absoluteStrokeWidth />
      {late ? "Atrasada · " : isToday ? "Hoje · " : ""}
      {formatDueOn(task.due_on)}
    </span>
  );
};

export const MemberBadge = ({ members, id }: { members?: WorkMember[]; id: string | null }) => {
  const name = memberName(members, id);
  if (!name) return <span className="nt-empty-value">Sem responsável</span>;
  return (
    <span className="nt-person" title={name}>
      <PersonAvatar name={name} />
      <span className="truncate">{name}</span>
    </span>
  );
};

export const UpdateKindBadge = ({ kind }: { kind: WorkUpdateKind }) => <Tag color={KIND_COLOR[kind]}>{UPDATE_KIND_LABEL[kind]}</Tag>;

/* ------------------------------------------------------------------------ */
/* Editor de tarefa                                                          */
/* ------------------------------------------------------------------------ */

export const TaskEditor = ({
  task,
  members,
  meetings,
  defaults,
  onClose,
}: {
  task?: WorkTask | null;
  members?: WorkMember[];
  meetings?: WorkMeeting[];
  defaults?: Partial<Pick<WorkTask, "status" | "meeting_id" | "assignee_id">>;
  onClose: () => void;
}) => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // responsável por pessoa: as várias contas admin de um sócio viram uma opção só
  const people = groupWorkPeople(members, user?.id);
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [status, setStatus] = useState<WorkTaskStatus>(task?.status ?? defaults?.status ?? "a_fazer");
  const [priority, setPriority] = useState<WorkTaskPriority>(task?.priority ?? "normal");
  const [assignee, setAssignee] = useState(task?.assignee_id ?? defaults?.assignee_id ?? "");
  const [dueOn, setDueOn] = useState(task?.due_on ?? "");
  const [meetingId, setMeetingId] = useState(task?.meeting_id ?? defaults?.meeting_id ?? "");
  const [busy, setBusy] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const input = {
        title,
        notes,
        status,
        priority,
        assignee_id: assignee || null,
        due_on: dueOn || null,
        meeting_id: meetingId || null,
      };
      if (task) await updateTask(task.id, input);
      else await createTask(input);
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
      toast.success(task ? "Tarefa salva" : "Tarefa criada");
      onClose();
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para salvar a tarefa");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!task || !window.confirm(`Apagar a tarefa "${task.title}"?`)) return;
    setBusy(true);
    try {
      await deleteTask(task.id);
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
      toast.success("Tarefa apagada");
      onClose();
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para apagar");
      setBusy(false);
    }
  };

  const formId = useId();
  return (
    <WorkModal
      title={task ? "Editar tarefa" : "Nova tarefa"}
      onClose={onClose}
      footer={
        <>
          {task ? (
            <button type="button" className="wk-btn" data-tone="danger" onClick={() => void remove()} disabled={busy}>
              <Trash2 aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth />
              Apagar
            </button>
          ) : null}
          <span className="flex-1" />
          <button type="button" className="wk-btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={formId} className="wk-btn" data-tone="primary" disabled={busy || !title.trim()}>
            {busy ? <Loader2 aria-hidden="true" size={14} className="animate-spin" /> : null}
            {task ? "Salvar" : "Criar tarefa"}
          </button>
        </>
      }
    >
      <form id={formId} className="wk-form" onSubmit={(event) => void save(event)}>
        <label className="wk-field">
          <span>Título</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder="O que precisa ser feito?" required />
        </label>
        <label className="wk-field">
          <span>Detalhes</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={4000} rows={3} placeholder="Contexto, links, critério de pronto" />
        </label>
        <div className="wk-form-row">
          <label className="wk-field">
            <span>Status</span>
            <select value={status} onChange={(event) => setStatus(event.target.value as WorkTaskStatus)}>
              {(Object.keys(TASK_STATUS_LABEL) as WorkTaskStatus[]).map((value) => (
                <option key={value} value={value}>
                  {TASK_STATUS_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="wk-field">
            <span>Prioridade</span>
            <select value={priority} onChange={(event) => setPriority(event.target.value as WorkTaskPriority)}>
              {(Object.keys(TASK_PRIORITY_LABEL) as WorkTaskPriority[]).map((value) => (
                <option key={value} value={value}>
                  {TASK_PRIORITY_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="wk-form-row">
          <label className="wk-field">
            <span>Responsável</span>
            <select
              value={people.find((person) => person.ids.includes(assignee))?.key ?? ""}
              onChange={(event) => {
                const person = people.find((item) => item.key === event.target.value);
                // mesma pessoa: mantém a conta que já estava
                if (person && person.ids.includes(assignee)) return;
                setAssignee(person ? personAccount(person, user?.id) : "");
              }}
            >
              <option value="">Sem responsável</option>
              {people.map((person) => (
                <option key={person.key} value={person.key}>
                  {person.label}
                </option>
              ))}
            </select>
          </label>
          <label className="wk-field">
            <span>Prazo</span>
            <input type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
          </label>
        </div>
        {meetings && meetings.length > 0 ? (
          <label className="wk-field">
            <span>Saiu da reunião</span>
            <select value={meetingId} onChange={(event) => setMeetingId(event.target.value)}>
              <option value="">Nenhuma</option>
              {meetings.map((meeting) => (
                <option key={meeting.id} value={meeting.id}>
                  {meeting.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </form>
    </WorkModal>
  );
};

/* ------------------------------------------------------------------------ */
/* Editor de reunião                                                         */
/* ------------------------------------------------------------------------ */

const nextRoundHour = () => {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(0, 0, 0);
  return isoToBelemLocal(date.toISOString());
};

export const MeetingEditor = ({
  meeting,
  onClose,
  onSaved,
}: {
  meeting?: WorkMeeting | null;
  onClose: () => void;
  onSaved?: (meeting: WorkMeeting) => void;
}) => {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(meeting?.title ?? "");
  const [startsAt, setStartsAt] = useState(meeting ? isoToBelemLocal(meeting.starts_at) : nextRoundHour());
  const [duration, setDuration] = useState(meeting?.duration_min ?? 30);
  const [link, setLink] = useState(meeting?.link ?? "");
  const [agenda, setAgenda] = useState(meeting?.agenda ?? "");
  const [busy, setBusy] = useState(false);
  const formId = useId();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !startsAt) return;
    setBusy(true);
    try {
      const input = { title, starts_at: belemLocalToIso(startsAt), duration_min: duration, link, agenda };
      const saved = meeting ? await updateMeeting(meeting.id, input) : await createMeeting(input);
      await queryClient.invalidateQueries({ queryKey: workKeys.meetings });
      toast.success(meeting ? "Reunião salva" : "Reunião marcada");
      onSaved?.(saved);
      onClose();
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para salvar a reunião");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!meeting || !window.confirm(`Apagar a reunião "${meeting.title}"? As tarefas dela continuam.`)) return;
    setBusy(true);
    try {
      await deleteMeeting(meeting.id);
      await queryClient.invalidateQueries({ queryKey: workKeys.meetings });
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
      toast.success("Reunião apagada");
      onClose();
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para apagar");
      setBusy(false);
    }
  };

  return (
    <WorkModal
      title={meeting ? "Editar reunião" : "Nova reunião"}
      onClose={onClose}
      footer={
        <>
          {meeting ? (
            <button type="button" className="wk-btn" data-tone="danger" onClick={() => void remove()} disabled={busy}>
              <Trash2 aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth />
              Apagar
            </button>
          ) : null}
          <span className="flex-1" />
          <button type="button" className="wk-btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={formId} className="wk-btn" data-tone="primary" disabled={busy || !title.trim()}>
            {busy ? <Loader2 aria-hidden="true" size={14} className="animate-spin" /> : null}
            {meeting ? "Salvar" : "Marcar reunião"}
          </button>
        </>
      }
    >
      <form id={formId} className="wk-form" onSubmit={(event) => void save(event)}>
        <label className="wk-field">
          <span>Assunto</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder="Ex.: Semanal de produto" required />
        </label>
        <div className="wk-form-row">
          <label className="wk-field">
            <span>Quando (horário de Belém)</span>
            <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
          </label>
          <label className="wk-field">
            <span>Duração</span>
            <select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
              {[15, 30, 45, 60, 90, 120].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes < 60 ? `${minutes} min` : `${minutes / 60} h${minutes % 60 ? " 30" : ""}`}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="wk-field">
          <span>Link da chamada</span>
          <input type="url" value={link} onChange={(event) => setLink(event.target.value)} maxLength={500} placeholder="https://meet.google.com/…" />
        </label>
        <label className="wk-field">
          <span>Pauta</span>
          <textarea value={agenda} onChange={(event) => setAgenda(event.target.value)} maxLength={4000} rows={4} placeholder="Um assunto por linha" />
        </label>
      </form>
    </WorkModal>
  );
};

/* ------------------------------------------------------------------------ */
/* Caixa de nova atualização                                                 */
/* ------------------------------------------------------------------------ */

const KIND_ORDER: WorkUpdateKind[] = ["atualizacao", "decisao", "bloqueio", "conquista"];

export const UpdateComposer = ({
  authorId,
  authorName,
  compact = false,
}: {
  authorId: string | undefined;
  authorName: string;
  compact?: boolean;
}) => {
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<WorkUpdateKind>("atualizacao");
  const [busy, setBusy] = useState(false);
  const bodyId = useId();

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim() || !authorId) return;
    setBusy(true);
    try {
      await createUpdate(body, kind, authorId);
      setBody("");
      setKind("atualizacao");
      await queryClient.invalidateQueries({ queryKey: workKeys.updates });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para publicar");
    } finally {
      setBusy(false);
    }
  };

  const writing = body.trim().length > 0;

  return (
    <form
      className="nt-comment"
      data-compact={compact || undefined}
      data-writing={writing || undefined}
      onSubmit={(event) => void publish(event)}
    >
      <PersonAvatar name={authorName} />
      <div className="nt-comment-main">
        <label className="sr-only" htmlFor={bodyId}>
          Nova atualização
        </label>
        <textarea
          id={bodyId}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void publish(event);
          }}
          rows={1}
          maxLength={4000}
          placeholder="Adicionar uma atualização…"
        />
        {writing ? (
          <div className="nt-comment-foot">
            <div role="radiogroup" aria-label="Tipo" className="nt-kind-pick">
              {KIND_ORDER.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={kind === value}
                  className="nt-kind-option"
                  onClick={() => setKind(value)}
                >
                  <Tag color={KIND_COLOR[value]}>{UPDATE_KIND_LABEL[value]}</Tag>
                </button>
              ))}
            </div>
            <button type="submit" className="wk-btn" data-tone="primary" data-size="sm" disabled={busy || !authorId}>
              {busy ? <Loader2 aria-hidden="true" size={14} className="animate-spin" /> : null}
              Publicar
            </button>
          </div>
        ) : null}
      </div>
    </form>
  );
};
