import { useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Dados do modo Work do admin (migration drizzle 0083): reuniões, tarefas e
 * atualizações da equipe, mais a lista de admins. Tudo real, do Supabase.
 */

export type WorkTaskStatus = "a_fazer" | "fazendo" | "feito";
export type WorkTaskPriority = "baixa" | "normal" | "alta";
export type WorkUpdateKind = "atualizacao" | "decisao" | "bloqueio" | "conquista";

export type WorkMember = { user_id: string; name: string; email: string | null };

export type WorkMeeting = {
  id: string;
  title: string;
  starts_at: string;
  duration_min: number;
  link: string | null;
  agenda: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkTask = {
  id: string;
  title: string;
  notes: string | null;
  status: WorkTaskStatus;
  priority: WorkTaskPriority;
  assignee_id: string | null;
  due_on: string | null;
  meeting_id: string | null;
  done_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkUpdate = {
  id: string;
  body: string;
  kind: WorkUpdateKind;
  author_id: string | null;
  created_at: string;
};

export const TASK_STATUS_LABEL: Record<WorkTaskStatus, string> = {
  a_fazer: "A fazer",
  fazendo: "Fazendo",
  feito: "Feito",
};

export const TASK_PRIORITY_LABEL: Record<WorkTaskPriority, string> = {
  baixa: "Baixa",
  normal: "Normal",
  alta: "Alta",
};

export const UPDATE_KIND_LABEL: Record<WorkUpdateKind, string> = {
  atualizacao: "Atualização",
  decisao: "Decisão",
  bloqueio: "Bloqueio",
  conquista: "Conquista",
};

// As tabelas do Work ainda não estão no types.ts gerado (a Lovable regenera
// depois de aplicar a migration). O acesso sem tipo fica preso aqui; o resto
// do app só vê os tipos acima.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas fora do types.ts gerado
const db = supabase as any;

type DbResult<T> = { data: T | null; error: { message: string; code?: string } | null };

const unwrap = <T>({ data, error }: DbResult<T>): T => {
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
};

/** A migration ainda não foi aplicada: tabela ou função não existe no banco. */
export const isWorkNotInstalled = (error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  const message = (error as { message?: string } | null)?.message ?? "";
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    (/admin_work_/.test(message) && /(does not exist|could not find|schema cache)/i.test(message))
  );
};

export const workKeys = {
  members: ["admin-work", "members"] as const,
  tasks: ["admin-work", "tasks"] as const,
  meetings: ["admin-work", "meetings"] as const,
  updates: ["admin-work", "updates"] as const,
};

/* ---------------------------------- leitura --------------------------------- */

const fetchMembers = async (): Promise<WorkMember[]> =>
  unwrap<WorkMember[]>(await db.rpc("admin_work_members")) ?? [];

const fetchTasks = async (): Promise<WorkTask[]> =>
  unwrap<WorkTask[]>(
    await db.from("admin_work_tasks").select("*").order("updated_at", { ascending: false }).limit(500),
  ) ?? [];

const fetchMeetings = async (): Promise<WorkMeeting[]> =>
  unwrap<WorkMeeting[]>(
    await db.from("admin_work_meetings").select("*").order("starts_at", { ascending: false }).limit(300),
  ) ?? [];

const fetchUpdates = async (): Promise<WorkUpdate[]> =>
  unwrap<WorkUpdate[]>(
    await db.from("admin_work_updates").select("*").order("created_at", { ascending: false }).limit(200),
  ) ?? [];

const queryOptions = { staleTime: 30_000, retry: (count: number, error: unknown) => !isWorkNotInstalled(error) && count < 2 };

export const useWorkMembers = (enabled = true) =>
  useQuery({ queryKey: workKeys.members, queryFn: fetchMembers, ...queryOptions, staleTime: 5 * 60_000, enabled });
export const useWorkTasks = (enabled = true) => useQuery({ queryKey: workKeys.tasks, queryFn: fetchTasks, ...queryOptions, enabled });
export const useWorkMeetings = (enabled = true) =>
  useQuery({ queryKey: workKeys.meetings, queryFn: fetchMeetings, ...queryOptions, enabled });
export const useWorkUpdates = (enabled = true) => useQuery({ queryKey: workKeys.updates, queryFn: fetchUpdates, ...queryOptions, enabled });

/** Mantém as três listas em dia quando outro admin mexe (Supabase Realtime). */
export const useWorkRealtime = () => {
  const queryClient = useQueryClient();
  // cada tela viva tem o seu canal: o admin mantém várias abas montadas
  const channelName = `admin-work-${useId().replace(/:/g, "")}`;
  useEffect(() => {
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_work_tasks" }, () => {
        void queryClient.invalidateQueries({ queryKey: workKeys.tasks });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_work_meetings" }, () => {
        void queryClient.invalidateQueries({ queryKey: workKeys.meetings });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_work_updates" }, () => {
        void queryClient.invalidateQueries({ queryKey: workKeys.updates });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [channelName, queryClient]);
};

/* ---------------------------------- escrita --------------------------------- */

export type WorkTaskInput = {
  title: string;
  notes?: string | null;
  status?: WorkTaskStatus;
  priority?: WorkTaskPriority;
  assignee_id?: string | null;
  due_on?: string | null;
  meeting_id?: string | null;
};

const clean = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export const createTask = async (input: WorkTaskInput) =>
  unwrap<WorkTask>(
    await db
      .from("admin_work_tasks")
      .insert({
        title: input.title.trim(),
        notes: clean(input.notes),
        status: input.status ?? "a_fazer",
        priority: input.priority ?? "normal",
        assignee_id: input.assignee_id ?? null,
        due_on: input.due_on || null,
        meeting_id: input.meeting_id ?? null,
        done_at: input.status === "feito" ? new Date().toISOString() : null,
      })
      .select("*")
      .single(),
  );

export const updateTask = async (id: string, patch: Partial<WorkTaskInput>) => {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.notes !== undefined) row.notes = clean(patch.notes);
  if (patch.priority !== undefined) row.priority = patch.priority;
  if (patch.assignee_id !== undefined) row.assignee_id = patch.assignee_id;
  if (patch.due_on !== undefined) row.due_on = patch.due_on || null;
  if (patch.meeting_id !== undefined) row.meeting_id = patch.meeting_id;
  if (patch.status !== undefined) {
    row.status = patch.status;
    row.done_at = patch.status === "feito" ? new Date().toISOString() : null;
  }
  return unwrap<WorkTask>(await db.from("admin_work_tasks").update(row).eq("id", id).select("*").single());
};

export const deleteTask = async (id: string) => {
  unwrap(await db.from("admin_work_tasks").delete().eq("id", id));
};

export type WorkMeetingInput = {
  title: string;
  starts_at: string;
  duration_min: number;
  link?: string | null;
  agenda?: string | null;
  notes?: string | null;
};

export const createMeeting = async (input: WorkMeetingInput) =>
  unwrap<WorkMeeting>(
    await db
      .from("admin_work_meetings")
      .insert({
        title: input.title.trim(),
        starts_at: input.starts_at,
        duration_min: input.duration_min,
        link: clean(input.link),
        agenda: clean(input.agenda),
        notes: clean(input.notes),
      })
      .select("*")
      .single(),
  );

export const updateMeeting = async (id: string, patch: Partial<WorkMeetingInput>) => {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.starts_at !== undefined) row.starts_at = patch.starts_at;
  if (patch.duration_min !== undefined) row.duration_min = patch.duration_min;
  if (patch.link !== undefined) row.link = clean(patch.link);
  if (patch.agenda !== undefined) row.agenda = clean(patch.agenda);
  if (patch.notes !== undefined) row.notes = clean(patch.notes);
  return unwrap<WorkMeeting>(await db.from("admin_work_meetings").update(row).eq("id", id).select("*").single());
};

export const deleteMeeting = async (id: string) => {
  unwrap(await db.from("admin_work_meetings").delete().eq("id", id));
};

export const createUpdate = async (body: string, kind: WorkUpdateKind, authorId: string) =>
  unwrap<WorkUpdate>(
    await db
      .from("admin_work_updates")
      .insert({ body: body.trim(), kind, author_id: authorId })
      .select("*")
      .single(),
  );

export const deleteUpdate = async (id: string) => {
  unwrap(await db.from("admin_work_updates").delete().eq("id", id));
};

/* ---------------------------------- datas ----------------------------------- */

const TZ = "America/Belem";

/** "AAAA-MM-DD" de hoje no horário de Belém (o mesmo "hoje" do painel). */
export const todayInBelem = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const formatMeetingWhen = (iso: string) => {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" })
    .format(date)
    .replace(/\./g, "");
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`;
};

export const formatDueOn = (dueOn: string) => {
  const [year, month, day] = dueOn.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "numeric", month: "short" }).format(date).replace(/\./g, "");
};

export const relativeTime = (iso: string, now = Date.now()) => {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "ontem" : `há ${days} dias`;
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "short" }).format(new Date(iso)).replace(/\./g, "");
};

/**
 * Converte o valor de um <input type="datetime-local"> (lido como horário de
 * Belém, UTC−3 o ano todo) para ISO, e o contrário.
 */
export const belemLocalToIso = (local: string) => new Date(`${local}:00-03:00`).toISOString();

export const isoToBelemLocal = (iso: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
};

export const memberName = (members: WorkMember[] | undefined, id: string | null | undefined) => {
  if (!id) return null;
  return members?.find((member) => member.user_id === id)?.name ?? "Admin";
};

/* ------------------------------- modo Work ---------------------------------- */

export const WORK_ROOT = "/admin/work";

export const isWorkPath = (pathname: string) => pathname === WORK_ROOT || pathname.startsWith(`${WORK_ROOT}/`);

/** Última página de cada modo, para a troca Painel / Work voltar onde você estava. */
const LAST_PATH_KEY = { painel: "velo:admin-ultima-painel", work: "velo:admin-ultima-work" } as const;

export const rememberAdminPath = (path: string) => {
  if (!path.startsWith("/admin/")) return;
  try {
    window.sessionStorage.setItem(LAST_PATH_KEY[isWorkPath(path) ? "work" : "painel"], path);
  } catch {
    // sessão bloqueada: a troca volta para a página inicial do modo
  }
};

export const adminModeTarget = (mode: "painel" | "work") => {
  let remembered: string | null = null;
  try {
    remembered = window.sessionStorage.getItem(LAST_PATH_KEY[mode]);
  } catch {
    remembered = null;
  }
  if (remembered && (mode === "work") === isWorkPath(remembered.split("?")[0])) return remembered;
  return mode === "work" ? WORK_ROOT : "/admin/painel";
};
