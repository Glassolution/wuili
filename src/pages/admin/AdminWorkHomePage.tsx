import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CircleAlert, CircleCheck, CircleDot, Loader, Plus } from "lucide-react";
import { NavMeetingIcon } from "@/components/admin/AdminNavIcons";
import { AdminShell } from "@/components/admin/AdminShell";
import { Empty, TodoBox, WorkHeading, WorkPage, type WorkProperty } from "@/components/admin/work/WorkPage";
import {
  DueChip,
  MeetingEditor,
  MemberBadge,
  PriorityTag,
  StatusTag,
  TaskEditor,
  UpdateComposer,
  UpdateKindBadge,
  WorkEmpty,
  WorkNotInstalled,
} from "@/components/admin/work/WorkParts";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  formatMeetingWhen,
  isWorkNotInstalled,
  memberName,
  relativeTime,
  samePersonIds,
  todayInBelem,
  updateTask,
  useWorkMeetings,
  useWorkMembers,
  useWorkRealtime,
  useWorkTasks,
  useWorkUpdates,
  workKeys,
  type WorkTask,
} from "@/lib/adminWork";

const PRIORITY_WEIGHT = { alta: 0, normal: 1, baixa: 2 } as const;
const PROP_ICON = { size: 16, strokeWidth: 1.5, absoluteStrokeWidth: true } as const;

/** Início do Work: números do dia como propriedades, reuniões, minhas tarefas e o mural. */
const AdminWorkHomePage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  useWorkRealtime();
  const members = useWorkMembers();
  const tasks = useWorkTasks();
  const meetings = useWorkMeetings();
  const updates = useWorkUpdates();
  const [editing, setEditing] = useState<WorkTask | "new" | null>(null);
  const [newMeeting, setNewMeeting] = useState(false);

  const today = todayInBelem();
  const now = Date.now();
  const myName = memberName(members.data, user?.id) ?? user?.email?.split("@")[0] ?? "Você";

  const summary = useMemo(() => {
    const list = tasks.data ?? [];
    const open = list.filter((task) => task.status !== "feito");
    const weekAgo = now - 7 * 24 * 60 * 60_000;
    return {
      open: open.length,
      late: open.filter((task) => task.due_on && task.due_on < today).length,
      doing: list.filter((task) => task.status === "fazendo").length,
      doneWeek: list.filter((task) => task.done_at && new Date(task.done_at).getTime() >= weekAgo).length,
    };
  }, [tasks.data, today, now]);

  const myIds = useMemo(() => samePersonIds(members.data, user?.id), [members.data, user?.id]);
  const myTasks = useMemo(
    () =>
      (tasks.data ?? [])
        .filter((task) => task.status !== "feito" && !!task.assignee_id && myIds.includes(task.assignee_id))
        .sort(
          (a, b) =>
            (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") ||
            PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority],
        )
        .slice(0, 8),
    [tasks.data, myIds],
  );

  const upcoming = useMemo(
    () =>
      (meetings.data ?? [])
        .filter((meeting) => new Date(meeting.starts_at).getTime() + meeting.duration_min * 60_000 >= now)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .slice(0, 5),
    [meetings.data, now],
  );

  const meetingsToday = upcoming.filter((meeting) => todayInBelem(new Date(meeting.starts_at)) === today).length;
  const notInstalled = [tasks.error, meetings.error, updates.error].some(isWorkNotInstalled);
  const loading = tasks.isLoading || meetings.isLoading;
  const num = (value: number) => (loading ? <Empty>—</Empty> : value);

  const properties: WorkProperty[] = notInstalled
    ? []
    : [
        { icon: <CircleDot {...PROP_ICON} />, label: "Tarefas abertas", value: num(summary.open) },
        { icon: <Loader {...PROP_ICON} />, label: "Em andamento", value: num(summary.doing) },
        {
          icon: <CircleAlert {...PROP_ICON} />,
          label: "Atrasadas",
          value: loading ? <Empty>—</Empty> : summary.late > 0 ? <span className="nt-bad">{summary.late}</span> : 0,
        },
        { icon: <CircleCheck {...PROP_ICON} />, label: "Feitas em 7 dias", value: num(summary.doneWeek) },
        { icon: <CalendarDays {...PROP_ICON} />, label: "Reuniões hoje", value: num(meetingsToday) },
      ];

  const finish = async (task: WorkTask) => {
    try {
      await updateTask(task.id, { status: "feito" });
      await queryClient.invalidateQueries({ queryKey: workKeys.tasks });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para concluir a tarefa");
    }
  };

  return (
    <AdminShell active="work" userId={user?.id ?? "admin"} fullBleed>
      <WorkPage
        title="Início"
        properties={properties}
        propertiesBeside
        actions={
          notInstalled ? null : (
            <>
              <button type="button" className="nt-ghost" onClick={() => setEditing("new")}>
                <Plus aria-hidden="true" size={14} strokeWidth={1.75} />
                Nova tarefa
              </button>
              <button type="button" className="nt-ghost" onClick={() => setNewMeeting(true)}>
                <CalendarDays aria-hidden="true" size={14} strokeWidth={1.75} />
                Marcar reunião
              </button>
            </>
          )
        }
      >
        {notInstalled ? (
          <WorkNotInstalled />
        ) : (
          <>
            <div className="nt-divider" />
            <UpdateComposer authorId={user?.id} authorName={myName} compact />
            <div className="nt-divider" />

            <section aria-labelledby="nt-proximas" className="nt-section">
              <WorkHeading id="nt-proximas" aside={<Link to="/admin/work/reunioes" className="nt-link-quiet">Ver todas</Link>}>
                Próximas reuniões
              </WorkHeading>
              {upcoming.length === 0 ? (
                <WorkEmpty title="Nenhuma reunião marcada" text="Marque a próxima conversa da equipe e deixe a pauta pronta." />
              ) : (
                <ul className="nt-rows">
                  {upcoming.map((meeting) => {
                    const start = new Date(meeting.starts_at).getTime();
                    const live = start <= now && now <= start + meeting.duration_min * 60_000;
                    return (
                      <li key={meeting.id}>
                        <Link to={`/admin/work/reunioes?id=${meeting.id}`} className="nt-page-row">
                          <NavMeetingIcon aria-hidden="true" size={16} className="nt-row-icon" />
                          <span className="nt-page-row-title">{meeting.title}</span>
                          {live ? <span className="nt-live">Agora</span> : null}
                          <span className="nt-row-meta">{formatMeetingWhen(meeting.starts_at)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="nt-minhas" className="nt-section">
              <WorkHeading
                id="nt-minhas"
                aside={<Link to="/admin/work/tarefas?filtro=minhas" className="nt-link-quiet">Abrir quadro</Link>}
              >
                Minhas tarefas
              </WorkHeading>
              {myTasks.length === 0 ? (
                <WorkEmpty title="Nada com você agora" text="Tarefas com você como responsável aparecem aqui, as mais urgentes primeiro." />
              ) : (
                <ul className="nt-todos">
                  {myTasks.map((task) => (
                    <li key={task.id} className="nt-todo">
                      <TodoBox checked={false} label={`Concluir ${task.title}`} onToggle={() => void finish(task)} />
                      <button type="button" className="nt-todo-text" onClick={() => setEditing(task)}>
                        {task.title}
                      </button>
                      <span className="nt-todo-meta">
                        {task.status === "fazendo" ? <StatusTag status="fazendo" /> : null}
                        {task.priority === "alta" ? <PriorityTag priority="alta" /> : null}
                        <DueChip task={task} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="nt-mural" className="nt-section">
              <WorkHeading id="nt-mural" aside={<Link to="/admin/work/atualizacoes" className="nt-link-quiet">Ver mural</Link>}>
                Atualizações recentes
              </WorkHeading>
              {(updates.data ?? []).length === 0 ? (
                <WorkEmpty title="Mural vazio" text="Conte o que andou hoje na caixa acima: a equipe vê na hora." />
              ) : (
                <ul className="nt-feed">
                  {(updates.data ?? []).slice(0, 5).map((update) => (
                    <li key={update.id} className="nt-feed-item">
                      <div className="nt-feed-head">
                        <MemberBadge members={members.data} id={update.author_id} />
                        <span className="nt-row-meta">{relativeTime(update.created_at)}</span>
                        <UpdateKindBadge kind={update.kind} />
                      </div>
                      <p className="nt-feed-body">{update.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </WorkPage>

      {editing ? (
        <TaskEditor
          task={editing === "new" ? null : editing}
          members={members.data}
          meetings={meetings.data}
          defaults={{ assignee_id: user?.id ?? null }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {newMeeting ? <MeetingEditor onClose={() => setNewMeeting(false)} /> : null}
    </AdminShell>
  );
};

export default AdminWorkHomePage;
