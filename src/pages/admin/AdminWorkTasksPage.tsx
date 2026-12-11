import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Columns3, Plus, StickyNote } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { WorkPage } from "@/components/admin/work/WorkPage";
import { DueChip, MemberBadge, PriorityTag, StatusTag, TaskEditor, WorkNotInstalled } from "@/components/admin/work/WorkParts";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  createTask,
  isWorkNotInstalled,
  updateTask,
  useWorkMeetings,
  useWorkMembers,
  useWorkRealtime,
  useWorkTasks,
  workKeys,
  type WorkTask,
  type WorkTaskStatus,
  groupWorkPeople,
} from "@/lib/adminWork";

const PRIORITY_WEIGHT = { alta: 0, normal: 1, baixa: 2 } as const;
/** "todas", "sem_dono", "feitas" ou "pessoa:<primeiro nome>" (uma aba por sócio). */
type Filter = string;

const TITLES: Record<string, string> = {
  todas: "Tarefas",
  sem_dono: "Tarefas sem responsável",
  feitas: "Tarefas concluídas",
};

/** Quadro de tarefas: uma coluna por status, arrastar muda o status. */
const AdminWorkTasksPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  useWorkRealtime();
  const members = useWorkMembers();
  const tasks = useWorkTasks();
  const meetings = useWorkMeetings();
  const [params, setParams] = useSearchParams();
  const people = useMemo(() => groupWorkPeople(members.data, user?.id), [members.data, user?.id]);
  const myPerson = people.find((person) => user?.id && person.ids.includes(user.id));
  // ?pessoa=<nome>; ?filtro=minhas (links antigos e o Início) vale a sua aba
  const filtro = params.get("filtro");
  const filter: Filter = params.get("pessoa")
    ? `pessoa:${params.get("pessoa")}`
    : filtro === "minhas"
      ? `pessoa:${myPerson?.key ?? "eu"}`
      : filtro === "sem_dono" || filtro === "feitas"
        ? filtro
        : "todas";
  const person = filter.startsWith("pessoa:") ? people.find((item) => `pessoa:${item.key}` === filter) : undefined;
  const personIds = useMemo(
    () => person?.ids ?? (filtro === "minhas" && user?.id ? [user.id] : []),
    [person, filtro, user?.id],
  );
  const filters: Array<{ value: Filter; label: string }> = [
    { value: "todas", label: "Quadro" },
    ...people.map((item) => ({ value: `pessoa:${item.key}`, label: `Tarefas de ${item.label}` })),
    { value: "sem_dono", label: "Sem responsável" },
    { value: "feitas", label: "Concluídas" },
  ];
  const pageTitle = person ? `Tarefas de ${person.label}` : TITLES[filter] ?? "Tarefas";
  const [editing, setEditing] = useState<WorkTask | { status: WorkTaskStatus; mine?: boolean } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<WorkTaskStatus | null>(null);
  const [adding, setAdding] = useState<WorkTaskStatus | null>(null);
  const [quickTitle, setQuickTitle] = useState("");

  // ?nova=1 / ?nova=minha (sidebar) e ?tarefa=<id> abrem a janela. O parâmetro
  // só sai do endereço quando a janela fecha: o admin remonta a aba quando a
  // busca muda, e limpar antes fecharia a janela na hora.
  const nova = params.get("nova");
  const openId = params.get("tarefa");
  useEffect(() => {
    if (nova) setEditing({ status: "a_fazer", mine: nova === "minha" });
  }, [nova]);
  useEffect(() => {
    if (!openId || !tasks.data) return;
    const task = tasks.data.find((item) => item.id === openId);
    if (task) setEditing(task);
  }, [openId, tasks.data]);

  const closeEditor = () => {
    setEditing(null);
    if (!nova && !openId) return;
    const next = new URLSearchParams(params);
    next.delete("nova");
    next.delete("tarefa");
    setParams(next, { replace: true });
  };

  const columns: WorkTaskStatus[] = filter === "feitas" ? ["feito"] : ["a_fazer", "fazendo", "feito"];

  const visible = useMemo(() => {
    const list = tasks.data ?? [];
    if (filter.startsWith("pessoa:")) return list.filter((task) => !!task.assignee_id && personIds.includes(task.assignee_id));
    if (filter === "sem_dono") return list.filter((task) => !task.assignee_id);
    return list;
  }, [tasks.data, filter, personIds]);

  const byColumn = useMemo(() => {
    const groups: Record<WorkTaskStatus, WorkTask[]> = { a_fazer: [], fazendo: [], feito: [] };
    for (const task of visible) groups[task.status].push(task);
    groups.a_fazer.sort(
      (a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] || (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"),
    );
    groups.fazendo.sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
    groups.feito.sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));
    if (filter !== "feitas") groups.feito = groups.feito.slice(0, 30);
    return groups;
  }, [visible, filter]);

  const meetingTitle = (id: string | null) => (id ? meetings.data?.find((meeting) => meeting.id === id)?.title : undefined);

  const moveTask = async (id: string, status: WorkTaskStatus) => {
    const task = tasks.data?.find((item) => item.id === id);
    if (!task || task.status === status) return;
    // muda na tela na hora; se o banco recusar, volta
    queryClient.setQueryData<WorkTask[]>(workKeys.tasks, (current) =>
      current?.map((item) => (item.id === id ? { ...item, status, done_at: status === "feito" ? new Date().toISOString() : null } : item)),
    );
    try {
      await updateTask(id, { status });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para mover a tarefa");
    } finally {
      void queryClient.invalidateQueries({ queryKey: workKeys.tasks });
    }
  };

  const quickAdd = async (event: FormEvent, status: WorkTaskStatus) => {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title) {
      setAdding(null);
      return;
    }
    setQuickTitle("");
    try {
      // na aba de uma pessoa, a tarefa nasce com ela (a sua conta, se a aba for sua)
      const owner = personIds.length ? (user?.id && personIds.includes(user.id) ? user.id : personIds[0]) : null;
      await createTask({ title, status, assignee_id: owner });
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
    } catch (error) {
      console.error("[admin-work]", error);
      setQuickTitle(title);
      toast.error("Não deu para criar a tarefa");
    }
  };

  const onDrop = (event: DragEvent, status: WorkTaskStatus) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain") || dragId;
    setOverColumn(null);
    setDragId(null);
    if (id) void moveTask(id, status);
  };

  const setFilter = (value: Filter) => {
    const next = new URLSearchParams(params);
    next.delete("filtro");
    next.delete("pessoa");
    if (value.startsWith("pessoa:")) next.set("pessoa", value.slice("pessoa:".length));
    else if (value !== "todas") next.set("filtro", value);
    setParams(next, { replace: true });
  };

  const notInstalled = isWorkNotInstalled(tasks.error);

  return (
    <AdminShell active="work" userId={user?.id ?? "admin"} fullBleed>
      <WorkPage title={pageTitle} width="wide">
        {notInstalled ? (
          <WorkNotInstalled />
        ) : (
          <>
            <div className="nt-viewbar">
              <div role="tablist" aria-label="Visões das tarefas" className="nt-views">
                {filters.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={filter === option.value}
                    className="nt-view"
                    onClick={() => setFilter(option.value)}
                  >
                    {option.value === "todas" ? <Columns3 aria-hidden="true" size={14} strokeWidth={1.75} /> : null}
                    {option.label}
                  </button>
                ))}
              </div>
              <button type="button" className="wk-btn" data-tone="primary" data-size="sm" onClick={() => setEditing({ status: "a_fazer" })}>
                Nova
              </button>
            </div>

            <div className="nt-board" data-single={columns.length === 1 || undefined}>
              {columns.map((status) => (
                <section
                  key={status}
                  className="nt-column"
                  data-status={status}
                  aria-label={`Coluna ${status}`}
                  data-over={overColumn === status || undefined}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    if (overColumn !== status) setOverColumn(status);
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node)) setOverColumn(null);
                  }}
                  onDrop={(event) => onDrop(event, status)}
                >
                  <header className="nt-column-head">
                    <StatusTag status={status} />
                    <span className="nt-column-count">{tasks.isLoading ? "" : byColumn[status].length}</span>
                    <button
                      type="button"
                      className="nt-icon-btn nt-column-add"
                      aria-label="Nova tarefa nesta coluna"
                      onClick={() => setEditing({ status })}
                    >
                      <Plus aria-hidden="true" size={14} strokeWidth={1.75} />
                    </button>
                  </header>

                  <ul className="nt-cards">
                    {tasks.isLoading
                      ? [0, 1].map((index) => <li key={index} className="nt-card nt-card-skeleton" aria-hidden="true" />)
                      : byColumn[status].map((task) => (
                          <li key={task.id}>
                            <button
                              type="button"
                              draggable
                              className="nt-card"
                              data-dragging={dragId === task.id || undefined}
                              data-done={task.status === "feito" || undefined}
                              onDragStart={(event) => {
                                event.dataTransfer.setData("text/plain", task.id);
                                event.dataTransfer.effectAllowed = "move";
                                setDragId(task.id);
                              }}
                              onDragEnd={() => {
                                setDragId(null);
                                setOverColumn(null);
                              }}
                              onClick={() => setEditing(task)}
                            >
                              <span className="nt-card-title">{task.title}</span>
                              <span className="nt-card-props">
                                {task.assignee_id ? <MemberBadge members={members.data} id={task.assignee_id} /> : null}
                                {task.priority !== "normal" ? <PriorityTag priority={task.priority} /> : null}
                                <DueChip task={task} />
                              </span>
                              {meetingTitle(task.meeting_id) ? (
                                <span className="nt-card-origin">
                                  <StickyNote aria-hidden="true" size={12} strokeWidth={1.5} absoluteStrokeWidth />
                                  {meetingTitle(task.meeting_id)}
                                </span>
                              ) : null}
                            </button>
                          </li>
                        ))}
                  </ul>

                  {adding === status ? (
                    <form className="nt-card nt-card-input" onSubmit={(event) => void quickAdd(event, status)}>
                      <label className="sr-only" htmlFor={`nt-nova-${status}`}>
                        Título da nova tarefa
                      </label>
                      <input
                        id={`nt-nova-${status}`}
                        autoFocus
                        value={quickTitle}
                        onChange={(event) => setQuickTitle(event.target.value)}
                        onBlur={() => !quickTitle.trim() && setAdding(null)}
                        onKeyDown={(event) => event.key === "Escape" && setAdding(null)}
                        placeholder="Digite um nome…"
                        maxLength={200}
                      />
                    </form>
                  ) : (
                    <button type="button" className="nt-column-new" onClick={() => setAdding(status)}>
                      <Plus aria-hidden="true" size={14} strokeWidth={1.75} />
                      Nova tarefa
                    </button>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </WorkPage>

      {editing ? (
        <TaskEditor
          task={"id" in editing ? editing : null}
          defaults={
            "id" in editing ? undefined : { status: editing.status, assignee_id: editing.mine ? user?.id ?? null : undefined }
          }
          members={members.data}
          meetings={meetings.data}
          onClose={closeEditor}
        />
      ) : null}
    </AdminShell>
  );
};

export default AdminWorkTasksPage;
