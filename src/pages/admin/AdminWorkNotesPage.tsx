import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Database, FileText, Plus, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { WorkPage } from "@/components/admin/work/WorkPage";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  NOTE_UNTITLED,
  WORK_ROOT,
  createNote,
  deleteNote,
  isWorkNotInstalled,
  relativeTime,
  updateNote,
  useWorkNotes,
  workKeys,
  type WorkNote,
} from "@/lib/adminWork";

const SAVE_DELAY = 700;

/** Aviso enquanto a migration das notas não foi aplicada. */
const NotesNotInstalled = () => (
  <div className="nt-callout" role="status">
    <Database aria-hidden="true" size={18} strokeWidth={1.5} />
    <div>
      <strong>As notas ainda não estão no banco</strong>
      <p>
        Falta aplicar a migration <code>0086_admin_work_notes.sql</code>. Assim que ela entrar, o Workspace passa a
        guardar as suas notas.
      </p>
    </div>
  </div>
);

/**
 * Página de uma nota, como uma página privada do Notion: título grande e texto
 * corrido, sem caixa. Salva sozinho enquanto você escreve.
 */
const NoteEditor = ({ note }: { note: WorkNote }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pending = useRef<{ title?: string; body?: string }>({});
  const timer = useRef<number>();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // nota nova (sem título e sem texto) já abre com o cursor no título
  useEffect(() => {
    if (!note.title && !note.body) titleRef.current?.focus();
    // só ao abrir a nota
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  const flush = async () => {
    window.clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = {};
    if (patch.title === undefined && patch.body === undefined) return;
    setState("saving");
    try {
      const saved = await updateNote(note.id, patch);
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) =>
        current?.map((item) => (item.id === saved.id ? { ...item, updated_at: saved.updated_at } : item)),
      );
      setState("saved");
    } catch (error) {
      console.error("[admin-work]", error);
      pending.current = { ...patch, ...pending.current };
      setState("idle");
      toast.error("Não deu para salvar a nota");
    }
  };

  // sai da página (ou troca de nota) com algo por salvar: salva antes
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => void flushRef.current(), []);

  const schedule = (patch: { title?: string; body?: string }) => {
    pending.current = { ...pending.current, ...patch };
    if (state === "saved") setState("idle");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
  };

  const changeTitle = (value: string) => {
    const next = value.replace(/\n/g, "");
    setTitle(next);
    // o nome na sidebar e na trilha muda junto, sem esperar o banco
    queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) =>
      current?.map((item) => (item.id === note.id ? { ...item, title: next } : item)),
    );
    schedule({ title: next.trim() });
  };

  const remove = async () => {
    window.clearTimeout(timer.current);
    pending.current = {};
    try {
      await deleteNote(note.id);
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) => current?.filter((item) => item.id !== note.id));
      navigate(WORK_ROOT, { replace: true });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para apagar a nota");
    }
  };

  return (
    <WorkPage
      title={
        <textarea
          ref={titleRef}
          className="nt-title-input"
          rows={1}
          value={title}
          maxLength={200}
          placeholder={NOTE_UNTITLED}
          aria-label="Título da nota"
          onChange={(event) => changeTitle(event.target.value)}
          onBlur={() => void flush()}
          onKeyDown={(event) => {
            // Enter no título desce para o texto, como no Notion
            if (event.key === "Enter") {
              event.preventDefault();
              bodyRef.current?.focus();
            }
          }}
        />
      }
      actions={
        <>
          <span className="nt-note-meta" aria-live="polite">
            {state === "saving" ? "Salvando…" : state === "saved" ? "Salvo" : ""}
          </span>
          {confirmDelete ? (
            <>
              <button type="button" className="nt-ghost" data-tone="danger" onClick={() => void remove()}>
                <Trash2 aria-hidden="true" size={14} strokeWidth={1.75} />
                Apagar de vez
              </button>
              <button type="button" className="nt-ghost" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" className="nt-ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden="true" size={14} strokeWidth={1.75} />
              Apagar
            </button>
          )}
        </>
      }
    >
      <textarea
        ref={bodyRef}
        className="nt-text nt-note-body"
        value={body}
        maxLength={50000}
        placeholder="Comece a escrever…"
        aria-label="Texto da nota"
        onChange={(event) => {
          setBody(event.target.value);
          schedule({ body: event.target.value });
        }}
        onBlur={() => void flush()}
      />
    </WorkPage>
  );
};

/** /admin/work/notas: sem ?id, a lista das suas notas; com ?id, a nota. */
const AdminWorkNotesPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const notes = useWorkNotes();
  const id = params.get("id");
  const note = id ? notes.data?.find((item) => item.id === id) : undefined;
  const notInstalled = isWorkNotInstalled(notes.error);

  const newNote = async () => {
    try {
      const created = await createNote();
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) => [...(current ?? []), created]);
      navigate(`${WORK_ROOT}/notas?id=${created.id}`);
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error(isWorkNotInstalled(error) ? "As notas ainda não estão no banco" : "Não deu para criar a nota");
    }
  };

  let content;
  if (notInstalled) {
    content = (
      <WorkPage title="Workspace">
        <NotesNotInstalled />
      </WorkPage>
    );
  } else if (id && note) {
    content = <NoteEditor key={note.id} note={note} />;
  } else if (id && notes.isLoading) {
    content = <WorkPage title="">{null}</WorkPage>;
  } else {
    const list = notes.data ?? [];
    content = (
      <WorkPage
        title="Workspace"
        actions={
          <button type="button" className="nt-ghost" onClick={() => void newNote()}>
            <Plus aria-hidden="true" size={14} strokeWidth={1.75} />
            Nova nota
          </button>
        }
      >
        {id ? <p className="nt-row-meta">Essa nota não existe mais.</p> : null}
        {list.length === 0 && !notes.isLoading ? (
          <p className="nt-empty">Nenhuma nota ainda. Só você vê o que escrever aqui.</p>
        ) : (
          <ul className="nt-note-list">
            {list.map((item) => (
              <li key={item.id}>
                <Link to={`${WORK_ROOT}/notas?id=${item.id}`} className="nt-note-link">
                  <FileText aria-hidden="true" size={16} strokeWidth={1.5} />
                  <span>{item.title || NOTE_UNTITLED}</span>
                  <span className="nt-row-meta">{relativeTime(item.updated_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </WorkPage>
    );
  }

  return (
    <AdminShell active="work" userId={user?.id ?? "admin"} fullBleed>
      {content}
    </AdminShell>
  );
};

export default AdminWorkNotesPage;
