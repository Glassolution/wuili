import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Database, FileText, FileUser, Plus } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { VisibilityMenu } from "@/components/admin/work/NoteVisibility";
import { NoteDrawLayer, NoteToolbar } from "@/components/admin/work/NoteDrawing";
import { NoteLiveLayer } from "@/components/admin/work/NoteLive";
import { useLiveColor, useNoteLive, type LiveDrawOp, type LiveField } from "@/components/admin/work/liveHooks";
import { drawingBottom, useNoteDrawing } from "@/components/admin/work/drawingHooks";
import { useCreateNote, useNoteTranslation, useToolbarPinned } from "@/components/admin/work/noteHooks";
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
  samePersonIds,
  updateNote,
  useWorkMembers,
  useWorkNotes,
  useWorkRealtime,
  workKeys,
  type WorkNote,
} from "@/lib/adminWork";
import { applySplice, diffSplice, shiftCaret, type TextSplice } from "@/lib/noteLiveText";

const SAVE_DELAY = 700;
/** chegou escrita do sócio há pouco: o texto do banco pode estar mais velho que o da tela */
const LIVE_QUIET = 3000;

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
  const { user } = useAuth();
  const members = useWorkMembers();
  const [translation, setTranslation] = useNoteTranslation(note.id);
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const pending = useRef<{ title?: string; body?: string }>({});
  const timer = useRef<number>();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const drawSend = useRef<(op: LiveDrawOp) => void>();
  const drawing = useNoteDrawing(note, drawSend);
  // o texto como está na tela (para achar o que mudou e aplicar o que o sócio escreveu)
  const values = useRef<Record<LiveField, string>>({ title: note.title, body: note.body });
  const lastRemote = useRef<Record<LiveField, number>>({ title: 0, body: 0 });
  const restore = useRef<{ field: LiveField; start: number; end: number } | null>(null);
  const [liveColor] = useLiveColor(user?.id);
  const myName = (memberName(members.data, user?.id) ?? "Admin").split(/\s+/)[0];
  const [pinned] = useToolbarPinned();
  // digitando no título ou no texto: com o olhinho fechado, a barra de baixo some
  const [typing, setTyping] = useState(false);
  // onde estava o cursor por último, para o emoji entrar ali (start -1 = no fim do texto)
  const caret = useRef<{ field: "title" | "body"; start: number; end: number }>({ field: "body", start: -1, end: -1 });
  const spacerRef = useRef<HTMLDivElement>(null);
  const [spacer, setSpacer] = useState(0);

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
  const fromDatabase = (field: LiveField) =>
    pending.current[field] === undefined &&
    document.activeElement !== (field === "title" ? titleRef.current : bodyRef.current) &&
    Date.now() - lastRemote.current[field] > LIVE_QUIET;
  useEffect(() => {
    if (!fromDatabase("title")) return;
    values.current.title = note.title;
    setTitle(note.title);
  }, [note.title]);
  useEffect(() => {
    if (!fromDatabase("body")) return;
    values.current.body = note.body;
    setBody(note.body);
  }, [note.body]);

  /** Mostra o título na tela e no nome da sidebar e da trilha, sem esperar o banco. */
  const showTitle = (next: string) => {
    setTitle(next);
    queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) =>
      current?.map((item) => (item.id === note.id ? { ...item, title: next } : item)),
    );
  };

  /** O sócio escreveu: entra no lugar certo e o seu cursor fica onde estava. */
  const applyRemoteText = (field: LiveField, op: TextSplice) => {
    const change = applySplice(values.current[field], op);
    if (!change) return;
    const next = change.text;
    values.current[field] = next;
    lastRemote.current[field] = Date.now();
    const element = field === "title" ? titleRef.current : bodyRef.current;
    if (element && document.activeElement === element) {
      restore.current = { field, start: shiftCaret(element.selectionStart, change), end: shiftCaret(element.selectionEnd, change) };
    }
    if (caret.current.field === field && caret.current.start >= 0) {
      caret.current = { field, start: shiftCaret(caret.current.start, change), end: shiftCaret(caret.current.end, change) };
    }
    // com algo seu por salvar, o que vai para o banco já leva o que ele escreveu
    if (pending.current[field] !== undefined) pending.current[field] = field === "title" ? next.trim() : next;
    if (field === "title") showTitle(next);
    else setBody(next);
  };

  const live = useNoteLive({
    noteId: note.id,
    enabled: note.is_public && !!user,
    me: { userId: user?.id ?? "", name: myName, color: liveColor, selfIds: samePersonIds(members.data, user?.id) },
    onText: applyRemoteText,
    onDraw: (op) => drawing.applyRemote(op),
  });
  drawSend.current = live.sendDraw;

  /** Muda o texto na tela e conta para o sócio o que mudou. */
  const setField = (field: LiveField, next: string) => {
    const op = diffSplice(values.current[field], next);
    values.current[field] = next;
    if (field === "title") showTitle(next);
    else setBody(next);
    if (op) live.sendText(field, op);
  };

  // depois da escrita do sócio, o cursor volta para onde você estava
  useLayoutEffect(() => {
    const target = restore.current;
    if (!target) return;
    restore.current = null;
    const element = target.field === "title" ? titleRef.current : bodyRef.current;
    if (element && document.activeElement === element) element.setSelectionRange(target.start, target.end);
  }, [title, body]);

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

  const rememberCaret = (field: "title" | "body") => (event: { currentTarget: HTMLTextAreaElement }) => {
    caret.current = { field, start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd };
  };

  const leaveField = (field: "title" | "body") => (event: { currentTarget: HTMLTextAreaElement }) => {
    rememberCaret(field)(event);
    setTyping(false);
    void flush();
  };

  /** Emoji da barra de baixo: entra onde estava o cursor e o cursor volta para depois dele. */
  const insertEmoji = (emoji: string) => {
    const { field, start, end } = caret.current;
    const current = values.current[field];
    const from = start < 0 ? current.length : Math.min(start, current.length);
    const to = end < 0 ? current.length : Math.min(Math.max(end, from), current.length);
    const next = `${current.slice(0, from)}${emoji}${current.slice(to)}`;
    if (next.length > (field === "title" ? 200 : 50000)) return;
    if (field === "title") changeTitle(next);
    else {
      setField("body", next);
      schedule({ body: next });
    }
    const position = from + emoji.length;
    caret.current = { field, start: position, end: position };
    window.requestAnimationFrame(() => {
      const element = field === "title" ? titleRef.current : bodyRef.current;
      element?.focus({ preventScroll: true });
      element?.setSelectionRange(position, position);
    });
  };

  // a página cresce até o fim do desenho (e ganha espaço embaixo enquanto você desenha)
  const bottom = drawingBottom(drawing.strokes);
  useLayoutEffect(() => {
    const top = spacerRef.current?.offsetTop ?? 0;
    setSpacer(Math.max(drawing.mode ? 240 : 0, Math.ceil(bottom + 80 - top)));
  }, [bottom, drawing.mode, body, translation]);

  const changeTitle = (value: string) => {
    const next = value.replace(/\n/g, "");
    setField("title", next);
    schedule({ title: next.trim() });
  };

  return (
    <WorkPage
      layer={
        translation ? undefined : (
          <>
            <NoteDrawLayer drawing={drawing} live={live} />
            <NoteLiveLayer live={live} noteId={note.id} strokes={drawing.strokes} />
          </>
        )
      }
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
          onChange={(event) => {
            setTyping(true);
            changeTitle(event.target.value);
          }}
          onSelect={rememberCaret("title")}
          onBlur={leaveField("title")}
          onKeyDown={(event) => {
            // Enter no título desce para o texto, como no Notion
            if (event.key === "Enter") {
              event.preventDefault();
              bodyRef.current?.focus();
            } else if (event.key === "Escape") event.currentTarget.blur();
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
                setField("body", translation.body);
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
          setTyping(true);
          setField("body", event.target.value);
          schedule({ body: event.target.value });
        }}
        onSelect={rememberCaret("body")}
        onBlur={leaveField("body")}
        onKeyDown={(event) => {
          // Esc sai do texto: a barra volta e as teclas da barra passam a valer
          if (event.key === "Escape") event.currentTarget.blur();
        }}
      />
      )}
      <div ref={spacerRef} aria-hidden="true" style={{ height: spacer }} />
      {translation ? null : (
        <NoteToolbar
          drawing={drawing}
          pinned={pinned}
          typing={typing}
          onEmoji={insertEmoji}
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
