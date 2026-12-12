import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Database, FileText, FileUser, Plus } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { VisibilityMenu } from "@/components/admin/work/NoteVisibility";
import { useCreateNote, useNoteTranslation } from "@/components/admin/work/noteHooks";
import { WorkPage } from "@/components/admin/work/WorkPage";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  NOTE_LANGUAGES,
  NOTE_UNTITLED,
  WORK_ROOT,
  isWorkNotInstalled,
  memberName,
  relativeTime,
  updateNote,
  useWorkMembers,
  useWorkNotes,
  useWorkRealtime,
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
  const [translation, setTranslation] = useNoteTranslation(note.id);
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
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
    // nota apagada (pelo "…" da barra de cima): não há o que salvar
    if (!queryClient.getQueryData<WorkNote[]>(workKeys.notes)?.some((item) => item.id === note.id)) return;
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

  // nota pública que o sócio mudou: traz o texto novo, se você não estiver
  // escrevendo naquele campo nem com algo por salvar
  useEffect(() => {
    if (pending.current.title === undefined && document.activeElement !== titleRef.current) setTitle(note.title);
  }, [note.title]);
  useEffect(() => {
    if (pending.current.body === undefined && document.activeElement !== bodyRef.current) setBody(note.body);
  }, [note.body]);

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

  return (
    <WorkPage
      title={
        translation ? (
          <span className="nt-translated-title">{translation.title || NOTE_UNTITLED}</span>
        ) : (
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
        )
      }
      actions={
        <span className="nt-note-meta" aria-live="polite">
          {state === "saving" ? "Salvando…" : state === "saved" ? "Salvo" : ""}
        </span>
      }
    >
      {translation ? (
        <>
          <div className="nt-translate-banner" role="status">
            <span>
              Tradução para {NOTE_LANGUAGES[translation.lang]}. O texto original continua salvo.
            </span>
            <button type="button" className="nt-ghost" onClick={() => setTranslation(null)}>
              Ver original
            </button>
            <button
              type="button"
              className="nt-ghost"
              onClick={() => {
                // troca o texto da nota pela tradução e salva
                changeTitle(translation.title);
                setBody(translation.body);
                schedule({ body: translation.body });
                setTranslation(null);
              }}
            >
              Usar a tradução na nota
            </button>
          </div>
          <div className="nt-text nt-note-body nt-translated-body">{translation.body}</div>
        </>
      ) : (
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
      )}
    </WorkPage>
  );
};

/** /admin/work/notas: sem ?id, a lista das suas notas; com ?id, a nota. */
const AdminWorkNotesPage = () => {
  const { user } = useAuth();
  useWorkRealtime();
  const [params] = useSearchParams();
  const notes = useWorkNotes();
  const members = useWorkMembers();
  const { creating, create } = useCreateNote();
  const [newMenu, setNewMenu] = useState(false);
  const newRef = useRef<HTMLButtonElement>(null);
  const id = params.get("id");
  const note = id ? notes.data?.find((item) => item.id === id) : undefined;
  const notInstalled = isWorkNotInstalled(notes.error);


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
          <>
            <button
              ref={newRef}
              type="button"
              className="nt-ghost"
              aria-haspopup="menu"
              aria-expanded={newMenu}
              disabled={creating}
              onClick={() => setNewMenu((current) => !current)}
            >
              <Plus aria-hidden="true" size={14} strokeWidth={1.75} />
              Nova nota
            </button>
            {newMenu ? (
              <VisibilityMenu
                anchorRef={newRef}
                title="Nova nota"
                onPick={(isPublic) => {
                  setNewMenu(false);
                  void create(isPublic);
                }}
                onClose={() => setNewMenu(false)}
              />
            ) : null}
          </>
        }
      >
        {id ? (
          <p className="nt-row-meta">Essa nota não abre: ela foi apagada ou é privada de quem criou.</p>
        ) : null}
        {list.length === 0 && !notes.isLoading ? (
          <p className="nt-empty">Nenhuma nota ainda. Na hora de criar, você escolhe se é privada ou pública.</p>
        ) : (
          <ul className="nt-note-list">
            {list.map((item) => (
              <li key={item.id}>
                <Link to={`${WORK_ROOT}/notas?id=${item.id}`} className="nt-note-link">
                  {item.is_public ? (
                    <FileUser aria-hidden="true" size={16} strokeWidth={1.5} />
                  ) : (
                    <FileText aria-hidden="true" size={16} strokeWidth={1.5} />
                  )}
                  <span>{item.title || NOTE_UNTITLED}</span>
                  <span className="nt-row-meta">
                    {item.is_public
                      ? item.owner_id === user?.id
                        ? "Pública"
                        : `Pública, de ${memberName(members.data, item.owner_id)}`
                      : "Privada"}
                    {" · "}
                    {relativeTime(item.updated_at)}
                  </span>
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
