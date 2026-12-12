import { useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TablesUpdate } from "@/integrations/supabase/types";

/**
 * Dados do modo Work do admin (migration drizzle 0085): reuniões, tarefas e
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

const db = supabase;

type DbResult = { data: unknown; error: { message: string; code?: string } | null };

// status, prioridade e tipo são text no banco, presos por CHECK aos valores
// dos tipos acima; por isso a linha vira o tipo do Work aqui, num lugar só.
const unwrap = <T>({ data, error }: DbResult): T => {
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
  notes: ["admin-work", "notes"] as const,
  favorites: ["admin-work", "favorites"] as const,
  translation: (noteId: string) => ["admin-work", "translation", noteId] as const,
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

/** Mantém as listas em dia quando outro admin mexe (Supabase Realtime). */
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
      .on("postgres_changes", { event: "*", schema: "public", table: "admin_work_notes" }, () => {
        void queryClient.invalidateQueries({ queryKey: workKeys.notes });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [channelName, queryClient]);
};

/* ---------------------------------- notas ----------------------------------- */

/**
 * Nota do Workspace. Privada: só o dono vê. Pública: os outros admins veem e
 * editam; só o dono apaga ou muda a visibilidade (garantido pela RLS, 0087).
 */
export type WorkNote = {
  id: string;
  owner_id: string;
  title: string;
  body: string;
  is_public: boolean;
  /** traços do pincel, lápis e marca-texto (migration 0091); ausente antes dela */
  drawing?: NoteStroke[];
  created_at: string;
  updated_at: string;
};

export const NOTE_UNTITLED = "Sem título";

const fetchNotes = async (): Promise<WorkNote[]> =>
  unwrap<WorkNote[]>(
    await db.from("admin_work_notes").select("*").order("created_at", { ascending: true }).limit(300),
  ) ?? [];

export const useWorkNotes = (enabled = true) =>
  useQuery({ queryKey: workKeys.notes, queryFn: fetchNotes, ...queryOptions, enabled });

export const createNote = async ({ title = "", isPublic = false }: { title?: string; isPublic?: boolean } = {}) =>
  unwrap<WorkNote>(
    await db
      .from("admin_work_notes")
      // privada é o padrão do banco: só manda a coluna quando é pública
      .insert({ title: title.trim(), body: "", ...(isPublic ? { is_public: true } : {}) })
      .select("*")
      .single(),
  );

export const updateNote = async (id: string, patch: Partial<Pick<WorkNote, "title" | "body" | "is_public">>) =>
  unwrap<WorkNote>(await db.from("admin_work_notes").update(patch).eq("id", id).select("*").single());

/* desenho da nota (migration 0091) */

export type NoteDrawTool = "pincel" | "lapis" | "marca";
export type NoteDrawColor = "ink" | "red" | "orange" | "yellow" | "green" | "blue" | "purple";

/** Um traço: ferramenta, cor e pontos [x, y, x, y, …] em px a partir do canto da coluna do texto. */
export type NoteStroke = { id?: string; tool: NoteDrawTool; color: NoteDrawColor; points: number[] };

// a coluna drawing (migration 0091) ainda não está no types.ts gerado: só esta
// gravação usa o cliente sem o esquema tipado. Trocar por `db` depois.
const drawingDb = supabase as unknown as SupabaseClient;

export const saveNoteDrawing = async (id: string, drawing: NoteStroke[]) =>
  unwrap<Pick<WorkNote, "id" | "updated_at">>(
    await drawingDb.from("admin_work_notes").update({ drawing }).eq("id", id).select("id, updated_at").single(),
  );

/** A coluna do desenho ainda não existe no banco (falta a migration 0091). */
export const isDrawingNotInstalled = (error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  const message = (error as { message?: string } | null)?.message ?? "";
  return code === "PGRST204" || code === "42703" || /drawing/.test(message);
};

export const deleteNote = async (id: string) => {
  unwrap<null>(await db.from("admin_work_notes").delete().eq("id", id));
};

/** Endereço da nota para mandar ao sócio (só abre para ele se a nota for pública). */
export const noteLink = (id: string) => `${window.location.origin}${WORK_ROOT}/notas?id=${id}`;

/* favoritos (migration 0088): ids das notas com estrela, de cada admin */

const fetchFavorites = async (): Promise<string[]> =>
  (unwrap<Array<{ note_id: string }>>(await db.from("admin_work_note_favorites").select("note_id").order("created_at")) ?? []).map(
    (row) => row.note_id,
  );

export const useWorkFavorites = (enabled = true) =>
  useQuery({ queryKey: workKeys.favorites, queryFn: fetchFavorites, ...queryOptions, enabled });

export const setNoteFavorite = async (noteId: string, favorite: boolean) => {
  if (favorite) unwrap<null>(await db.from("admin_work_note_favorites").insert({ note_id: noteId }));
  else unwrap<null>(await db.from("admin_work_note_favorites").delete().eq("note_id", noteId));
};

/* tradução (edge function admin-work-translate): só mostra, não grava */

export type NoteLanguage = "pt" | "en" | "es";
export const NOTE_LANGUAGES: Record<NoteLanguage, string> = { pt: "Português", en: "Inglês", es: "Espanhol" };
export type NoteTranslation = { lang: NoteLanguage; title: string; body: string };

export const translateNote = async (note: Pick<WorkNote, "title" | "body">, target: NoteLanguage): Promise<NoteTranslation> => {
  const result = await supabase.functions.invoke("admin-work-translate", {
    body: { title: note.title, body: note.body, target },
  });
  const data = result.data as { title?: string; body?: string; error?: string } | null;
  const error = result.error as { message?: string } | null;
  if (error || !data || data.error) throw new Error(data?.error ?? error?.message ?? "A tradução falhou");
  return { lang: target, title: data.title ?? note.title, body: data.body ?? note.body };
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
  const row: TablesUpdate<"admin_work_tasks"> = {};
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
  unwrap<null>(await db.from("admin_work_tasks").delete().eq("id", id));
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
  const row: TablesUpdate<"admin_work_meetings"> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.starts_at !== undefined) row.starts_at = patch.starts_at;
  if (patch.duration_min !== undefined) row.duration_min = patch.duration_min;
  if (patch.link !== undefined) row.link = clean(patch.link);
  if (patch.agenda !== undefined) row.agenda = clean(patch.agenda);
  if (patch.notes !== undefined) row.notes = clean(patch.notes);
  return unwrap<WorkMeeting>(await db.from("admin_work_meetings").update(row).eq("id", id).select("*").single());
};

export const deleteMeeting = async (id: string) => {
  unwrap<null>(await db.from("admin_work_meetings").delete().eq("id", id));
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
  unwrap<null>(await db.from("admin_work_updates").delete().eq("id", id));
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
  const name = members?.find((member) => member.user_id === id)?.name;
  if (!name) return "Admin";
  // conta com apelido (ex.: "Cas" do Lucas) aparece com o nome da pessoa
  const alias = PERSON_ALIASES[normalizeFirstName(name)];
  return alias ? capitalize(alias) : name;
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

/* --------------------------------- pessoas ---------------------------------- */

export type WorkPerson = { key: string; label: string; ids: string[] };

const normalizeFirstName = (name: string) =>
  name
    .trim()
    .split(/\s+/)[0]
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * Apelidos de contas admin da mesma pessoa, pelo primeiro nome (sem acento,
 * minúsculo). "Cas" é uma segunda conta do Lucas (confirmado pelo dono,
 * 11/12/2026). Contas com o mesmo primeiro nome já se juntam sozinhas.
 */
const PERSON_ALIASES: Record<string, string> = { cas: "lucas" };

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * Uma entrada por pessoa: contas admin com o mesmo primeiro nome (ou apelido
 * conhecido) viram uma pessoa só. Você primeiro, os outros em ordem alfabética.
 */
export const groupWorkPeople = (members: WorkMember[] | undefined, myId: string | undefined): WorkPerson[] => {
  const map = new Map<string, WorkPerson & { named: boolean }>();
  for (const member of members ?? []) {
    const own = normalizeFirstName(member.name);
    if (!own) continue;
    const key = PERSON_ALIASES[own] ?? own;
    const aliased = key !== own;
    const label = aliased ? capitalize(key) : capitalize(member.name.trim().split(/\s+/)[0]);
    const person = map.get(key) ?? { key, label, ids: [], named: !aliased };
    if (!person.named && !aliased) {
      person.label = label;
      person.named = true;
    }
    person.ids.push(member.user_id);
    map.set(key, person);
  }
  return [...map.values()]
    .map(({ named: _named, ...person }) => person)
    .sort((a, b) => {
      const mineA = myId ? a.ids.includes(myId) : false;
      const mineB = myId ? b.ids.includes(myId) : false;
      if (mineA !== mineB) return mineA ? -1 : 1;
      return a.label.localeCompare(b.label, "pt-BR");
    });
};

/** Conta que recebe a tarefa ao escolher a pessoa: a sua, se for você; senão a primeira. */
export const personAccount = (person: WorkPerson, myId: string | undefined) =>
  myId && person.ids.includes(myId) ? myId : person.ids[0];

/** Contas da mesma pessoa que `userId` (ela mesma, se não estiver na lista). */
export const samePersonIds = (members: WorkMember[] | undefined, userId: string | undefined): string[] => {
  if (!userId) return [];
  const person = groupWorkPeople(members, userId).find((item) => item.ids.includes(userId));
  return person?.ids ?? [userId];
};
