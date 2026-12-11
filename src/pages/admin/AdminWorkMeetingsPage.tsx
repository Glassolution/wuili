import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clock3, ExternalLink, Link2, ListChecks, Pencil, Plus, StickyNote, UserRound } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { Empty, TodoBox, WorkHeading, WorkPage, type WorkProperty } from "@/components/admin/work/WorkPage";
import { DueChip, MeetingEditor, MemberBadge, TaskEditor, WorkEmpty, WorkNotInstalled } from "@/components/admin/work/WorkParts";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  createTask,
  formatMeetingWhen,
  isWorkNotInstalled,
  updateMeeting,
  updateTask,
  useWorkMeetings,
  useWorkMembers,
  useWorkRealtime,
  useWorkTasks,
  workKeys,
  type WorkMeeting,
  type WorkTask,
} from "@/lib/adminWork";

type View = "proximas" | "anteriores";

const PROP_ICON = { size: 16, strokeWidth: 1.5, absoluteStrokeWidth: true } as const;
const meetingEnd = (meeting: WorkMeeting) => new Date(meeting.starts_at).getTime() + meeting.duration_min * 60_000;

/** Ata: texto corrido, sem caixa, que salva ao sair do campo. */
const MeetingNotes = ({ meeting }: { meeting: WorkMeeting }) => {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(meeting.notes ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");

  useEffect(() => {
    setValue(meeting.notes ?? "");
    setState("idle");
  }, [meeting.id, meeting.notes]);

  const save = async () => {
    if ((meeting.notes ?? "") === value.trim()) return;
    setState("saving");
    try {
      await updateMeeting(meeting.id, { notes: value });
      await queryClient.invalidateQueries({ queryKey: workKeys.meetings });
      setState("saved");
    } catch (error) {
      console.error("[admin-work]", error);
      setState("idle");
      toast.error("Não deu para salvar a ata");
    }
  };

  return (
    <section className="nt-section" aria-labelledby="nt-ata">
      <WorkHeading
        id="nt-ata"
        aside={
          <span className="nt-row-meta" aria-live="polite">
            {state === "saving" ? "Salvando…" : state === "saved" ? "Salvo" : ""}
          </span>
        }
      >
        Ata
      </WorkHeading>
      <textarea
        className="nt-text"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (state === "saved") setState("idle");
        }}
        onBlur={() => void save()}
        maxLength={20000}
        placeholder="Escreva o que foi falado e decidido. Salva sozinho quando você sai do texto."
        aria-labelledby="nt-ata"
      />
    </section>
  );
};

/** Reuniões: tabela com as próximas e as anteriores; cada uma abre como página (?id=). */
const AdminWorkMeetingsPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  useWorkRealtime();
  const members = useWorkMembers();
  const meetings = useWorkMeetings();
  const tasks = useWorkTasks();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<View>("proximas");
  const [meetingEditor, setMeetingEditor] = useState<WorkMeeting | "new" | null>(null);
  const [taskEditor, setTaskEditor] = useState<WorkTask | null>(null);
  const [quickTitle, setQuickTitle] = useState("");

  const now = Date.now();
  const lists = useMemo(() => {
    const all = meetings.data ?? [];
    return {
      proximas: all.filter((meeting) => meetingEnd(meeting) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
      anteriores: all.filter((meeting) => meetingEnd(meeting) < now).sort((a, b) => b.starts_at.localeCompare(a.starts_at)),
    };
  }, [meetings.data, now]);

  const selected = (meetings.data ?? []).find((meeting) => meeting.id === params.get("id")) ?? null;
  const tasksByMeeting = useMemo(() => {
    const map = new Map<string, WorkTask[]>();
    for (const task of tasks.data ?? []) {
      if (!task.meeting_id) continue;
      map.set(task.meeting_id, [...(map.get(task.meeting_id) ?? []), task]);
    }
    return map;
  }, [tasks.data]);
  const meetingTasks = selected ? tasksByMeeting.get(selected.id) ?? [] : [];

  const addTask = async (event: FormEvent) => {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title || !selected) return;
    setQuickTitle("");
    try {
      await createTask({ title, meeting_id: selected.id });
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
    } catch (error) {
      console.error("[admin-work]", error);
      setQuickTitle(title);
      toast.error("Não deu para criar a tarefa");
    }
  };

  const toggleDone = async (task: WorkTask) => {
    try {
      await updateTask(task.id, { status: task.status === "feito" ? "a_fazer" : "feito" });
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para atualizar a tarefa");
    }
  };

  const notInstalled = isWorkNotInstalled(meetings.error);

  const editors = (
    <>
      {meetingEditor ? (
        <MeetingEditor
          meeting={meetingEditor === "new" ? null : meetingEditor}
          onClose={() => setMeetingEditor(null)}
          onSaved={(meeting) => setParams({ id: meeting.id }, { replace: meetingEditor !== "new" })}
        />
      ) : null}
      {taskEditor ? (
        <TaskEditor task={taskEditor} members={members.data} meetings={meetings.data} onClose={() => setTaskEditor(null)} />
      ) : null}
    </>
  );

  /* ------------------------------ uma reunião ------------------------------ */
  if (selected) {
    const start = new Date(selected.starts_at).getTime();
    const live = start <= now && now <= meetingEnd(selected);
    const properties: WorkProperty[] = [
      {
        icon: <CalendarDays {...PROP_ICON} />,
        label: "Quando",
        value: (
          <span className="nt-inline">
            {formatMeetingWhen(selected.starts_at)}
            {live ? <span className="nt-live">Agora</span> : null}
          </span>
        ),
      },
      { icon: <Clock3 {...PROP_ICON} />, label: "Duração", value: `${selected.duration_min} min` },
      {
        icon: <Link2 {...PROP_ICON} />,
        label: "Chamada",
        value: selected.link ? (
          <a href={selected.link} target="_blank" rel="noreferrer" className="nt-url">
            {selected.link.replace(/^https?:\/\//, "")}
          </a>
        ) : (
          <Empty>Vazio</Empty>
        ),
      },
      { icon: <UserRound {...PROP_ICON} />, label: "Criada por", value: <MemberBadge members={members.data} id={selected.created_by} /> },
      {
        icon: <ListChecks {...PROP_ICON} />,
        label: "Tarefas",
        value: meetingTasks.length ? `${meetingTasks.filter((task) => task.status === "feito").length} de ${meetingTasks.length} feitas` : <Empty>Nenhuma</Empty>,
      },
    ];

    const agenda = (selected.agenda ?? "")
      .split("\n")
      .map((line) => line.replace(/^\s*[-*•\d.)]+\s*/, "").trim())
      .filter(Boolean);

    return (
      <AdminShell active="work" userId={user?.id ?? "admin"} fullBleed>
        <WorkPage
          title={selected.title}
          properties={properties}
          actions={
            <>
              {selected.link ? (
                <a href={selected.link} target="_blank" rel="noreferrer" className="nt-ghost">
                  <ExternalLink aria-hidden="true" size={14} strokeWidth={1.75} />
                  Entrar na chamada
                </a>
              ) : null}
              <button type="button" className="nt-ghost" onClick={() => setMeetingEditor(selected)}>
                <Pencil aria-hidden="true" size={14} strokeWidth={1.75} />
                Editar
              </button>
            </>
          }
        >
          <div className="nt-divider" />

          <section className="nt-section" aria-labelledby="nt-pauta">
            <WorkHeading id="nt-pauta">Pauta</WorkHeading>
            {agenda.length ? (
              <ul className="nt-bullets">
                {agenda.map((line, index) => (
                  <li key={`${index}-${line}`}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="nt-placeholder">Sem pauta. Use Editar para escrever um assunto por linha.</p>
            )}
          </section>

          <MeetingNotes meeting={selected} />

          <section className="nt-section" aria-labelledby="nt-meeting-tasks">
            <WorkHeading id="nt-meeting-tasks">Tarefas que saíram daqui</WorkHeading>
            <ul className="nt-todos">
              {meetingTasks.map((task) => (
                <li key={task.id} className="nt-todo">
                  <TodoBox checked={task.status === "feito"} label={`Concluir ${task.title}`} onToggle={() => void toggleDone(task)} />
                  <button
                    type="button"
                    className="nt-todo-text"
                    data-done={task.status === "feito" || undefined}
                    onClick={() => setTaskEditor(task)}
                  >
                    {task.title}
                  </button>
                  <span className="nt-todo-meta">
                    {task.assignee_id ? <MemberBadge members={members.data} id={task.assignee_id} /> : null}
                    <DueChip task={task} />
                  </span>
                </li>
              ))}
              <li className="nt-todo">
                <span className="nt-check" data-ghost aria-hidden="true" />
                <form className="flex-1" onSubmit={(event) => void addTask(event)}>
                  <label className="sr-only" htmlFor="nt-meeting-quick">
                    Nova tarefa desta reunião
                  </label>
                  <input
                    id="nt-meeting-quick"
                    className="nt-todo-input"
                    value={quickTitle}
                    onChange={(event) => setQuickTitle(event.target.value)}
                    placeholder="Nova tarefa, Enter para criar"
                    maxLength={200}
                  />
                </form>
              </li>
            </ul>
          </section>
        </WorkPage>
        {editors}
      </AdminShell>
    );
  }

  /* ------------------------------- a tabela -------------------------------- */
  const list = lists[view];
  return (
    <AdminShell active="work" userId={user?.id ?? "admin"} fullBleed>
      <WorkPage title="Reuniões" width="wide">
        {notInstalled ? (
          <WorkNotInstalled />
        ) : (
          <>
            <div className="nt-viewbar">
              <div role="tablist" aria-label="Visões das reuniões" className="nt-views">
                {(
                  [
                    ["proximas", `Próximas${lists.proximas.length ? ` ${lists.proximas.length}` : ""}`],
                    ["anteriores", "Anteriores"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={view === value}
                    className="nt-view"
                    onClick={() => setView(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" className="wk-btn" data-tone="primary" data-size="sm" onClick={() => setMeetingEditor("new")}>
                Nova
              </button>
            </div>

            <div className="nt-table" role="table" aria-label="Reuniões">
              <div className="nt-tr nt-th" role="row">
                <span role="columnheader">
                  <StickyNote aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth /> Nome
                </span>
                <span role="columnheader">
                  <CalendarDays aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth /> Quando
                </span>
                <span role="columnheader">
                  <Clock3 aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth /> Duração
                </span>
                <span role="columnheader">
                  <ListChecks aria-hidden="true" size={14} strokeWidth={1.5} absoluteStrokeWidth /> Tarefas
                </span>
              </div>
              {meetings.isLoading ? (
                <div className="nt-tr" role="row">
                  <span role="cell" className="nt-row-meta">
                    Carregando…
                  </span>
                </div>
              ) : list.length === 0 ? (
                <div className="nt-table-empty">
                  <WorkEmpty
                    title={view === "proximas" ? "Nenhuma reunião marcada" : "Nenhuma reunião ainda"}
                    text={view === "proximas" ? "Marque uma e já deixe a pauta pronta." : "As reuniões que já passaram ficam aqui, com a ata."}
                  />
                </div>
              ) : (
                list.map((meeting) => {
                  const start = new Date(meeting.starts_at).getTime();
                  const live = start <= now && now <= meetingEnd(meeting);
                  const items = tasksByMeeting.get(meeting.id) ?? [];
                  return (
                    <Link key={meeting.id} to={`?id=${meeting.id}`} className="nt-tr" role="row">
                      <span role="cell" className="nt-td-title">
                        <StickyNote aria-hidden="true" size={16} strokeWidth={1.5} absoluteStrokeWidth className="nt-row-icon" />
                        <span className="truncate">{meeting.title}</span>
                        {live ? <span className="nt-live">Agora</span> : null}
                      </span>
                      <span role="cell">{formatMeetingWhen(meeting.starts_at)}</span>
                      <span role="cell">{meeting.duration_min} min</span>
                      <span role="cell">
                        {items.length ? `${items.filter((task) => task.status === "feito").length}/${items.length}` : <Empty>—</Empty>}
                      </span>
                    </Link>
                  );
                })
              )}
              <button type="button" className="nt-table-new" onClick={() => setMeetingEditor("new")}>
                <Plus aria-hidden="true" size={14} strokeWidth={1.75} />
                Nova reunião
              </button>
            </div>
          </>
        )}
      </WorkPage>
      {editors}
    </AdminShell>
  );
};

export default AdminWorkMeetingsPage;
