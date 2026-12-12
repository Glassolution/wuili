import { useRef, useState } from "react";
import { Ellipsis, Eye, EyeOff, Languages, Link2, Loader2, Lock, Star, Trash2, Users, X } from "lucide-react";
import { Floating, VisibilityOptions } from "@/components/admin/work/NoteVisibility";
import {
  copyNoteLink,
  useDeleteNote,
  useNoteTranslation,
  useSetVisibility,
  useToggleFavorite,
  useToolbarPinned,
} from "@/components/admin/work/noteHooks";
import { LiveColorPicker, NoteLiveFaces } from "@/components/admin/work/NoteLive";
import { useLiveColor } from "@/components/admin/work/liveHooks";
import { veloToast as toast } from "@/components/ui/velo-toast";
import { useAuth } from "@/contexts/AuthContext";
import { NOTE_LANGUAGES, translateNote, useWorkFavorites, type NoteLanguage, type WorkNote } from "@/lib/adminWork";

const ICON = { size: 16, strokeWidth: 1.5, absoluteStrokeWidth: true } as const;

type Panel = "translate" | "share" | "more" | null;

/**
 * Botões do canto direito da barra de cima, numa nota (como no Notion):
 * Traduzir, Compartilhar (quem vê + link), copiar link, favoritar e "…".
 */
export const NoteActions = ({ note, mine, ownerName }: { note: WorkNote; mine: boolean; ownerName: string }) => {
  const [panel, setPanel] = useState<Panel>(null);
  const [translating, setTranslating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const translateRef = useRef<HTMLButtonElement>(null);
  const shareRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [translation, setTranslation] = useNoteTranslation(note.id);
  const favorites = useWorkFavorites();
  const toggleFavorite = useToggleFavorite();
  const setVisibility = useSetVisibility();
  const removeNote = useDeleteNote();
  const [pinned, setPinned] = useToolbarPinned();
  const { user } = useAuth();
  const [liveColor, setLiveColor] = useLiveColor(user?.id);
  const favorite = favorites.data?.includes(note.id) ?? false;
  const isPublic = !!note.is_public;

  const close = () => {
    setPanel(null);
    setConfirmDelete(false);
  };
  const toggle = (next: Panel) => {
    setConfirmDelete(false);
    setPanel((current) => (current === next ? null : next));
  };

  const translate = async (lang: NoteLanguage) => {
    close();
    setTranslating(true);
    try {
      setTranslation(await translateNote(note, lang));
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error(error instanceof Error && error.message ? error.message : "A tradução falhou");
    } finally {
      setTranslating(false);
    }
  };

  return (
    <div className="nt-note-actions">
      {translation ? (
        <span className="nt-translate-pill">
          <Languages aria-hidden="true" size={14} strokeWidth={1.75} />
          Traduzido para {NOTE_LANGUAGES[translation.lang]}
          <button type="button" onClick={() => setTranslation(null)} aria-label="Ver o original" title="Ver o original">
            <X aria-hidden="true" size={13} strokeWidth={2} />
          </button>
        </span>
      ) : (
        <button
          ref={translateRef}
          type="button"
          className="nt-translate-pill"
          aria-haspopup="menu"
          aria-expanded={panel === "translate"}
          disabled={translating}
          onClick={() => toggle("translate")}
        >
          {translating ? (
            <Loader2 aria-hidden="true" size={14} strokeWidth={1.75} className="animate-spin" />
          ) : (
            <Languages aria-hidden="true" size={14} strokeWidth={1.75} />
          )}
          {translating ? "Traduzindo…" : "Traduzir"}
        </button>
      )}
      {panel === "translate" ? (
        <Floating anchorRef={translateRef} label="Traduzir para" width={200} align="end" onClose={close}>
          <p className="nt-menu-label">Traduzir para</p>
          {(Object.keys(NOTE_LANGUAGES) as NoteLanguage[]).map((lang) => (
            <button key={lang} type="button" role="menuitem" className="nt-menu-item" onClick={() => void translate(lang)}>
              {NOTE_LANGUAGES[lang]}
            </button>
          ))}
        </Floating>
      ) : null}

      <NoteLiveFaces noteId={note.id} />
      <button
        type="button"
        className="nt-icon-btn nt-eye"
        aria-pressed={pinned}
        onClick={() => setPinned(!pinned)}
        aria-label={pinned ? "Barra de opções à vista (clique para esconder e usar as teclas R, L, M, E e H)" : "Barra de opções escondida: teclas R, L, M, E e H (clique para deixar à vista)"}
        title={pinned ? "Barra de opções: à vista" : "Barra de opções escondida · teclas R, L, M, E e H"}
      >
        {pinned ? <Eye aria-hidden="true" size={18} strokeWidth={1.5} /> : <EyeOff aria-hidden="true" size={18} strokeWidth={1.5} />}
      </button>
      <button
        ref={shareRef}
        type="button"
        className="nt-share-btn"
        aria-haspopup="dialog"
        aria-expanded={panel === "share"}
        onClick={() => toggle("share")}
      >
        {isPublic ? <Users aria-hidden="true" size={15} strokeWidth={1.75} /> : <Lock aria-hidden="true" size={15} strokeWidth={1.75} />}
        Compartilhar
      </button>
      {panel === "share" ? (
        <Floating anchorRef={shareRef} label="Compartilhar" role="dialog" width={300} align="end" onClose={close}>
          <p className="nt-menu-label">Quem vê esta nota</p>
          {mine ? (
            <VisibilityOptions value={isPublic} onPick={(next) => void setVisibility(note, next)} />
          ) : (
            <p className="nt-share-note">
              <Users aria-hidden="true" size={16} strokeWidth={1.5} />
              Pública, criada por {ownerName}. Só quem criou muda quem vê.
            </p>
          )}
          <div className="nt-menu-sep" />
          <button type="button" className="nt-menu-item" onClick={() => void copyNoteLink(note)}>
            <Link2 aria-hidden="true" {...ICON} />
            <span className="flex-1">
              Copiar link
              <span className="nt-menu-sub">
                {isPublic ? "O seu sócio abre direto por ele" : "Privada: o link só abre para você"}
              </span>
            </span>
          </button>
        </Floating>
      ) : null}

      <button type="button" className="nt-icon-btn" onClick={() => void copyNoteLink(note)} aria-label="Copiar link" title="Copiar link">
        <Link2 aria-hidden="true" size={18} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        className="nt-icon-btn nt-star"
        aria-pressed={favorite}
        onClick={() => void toggleFavorite(note.id, !favorite)}
        aria-label={favorite ? "Tirar dos favoritos" : "Favoritar"}
        title={favorite ? "Tirar dos favoritos" : "Favoritar"}
      >
        <Star aria-hidden="true" size={18} strokeWidth={1.5} fill={favorite ? "currentColor" : "none"} />
      </button>
      <button
        ref={moreRef}
        type="button"
        className="nt-icon-btn"
        aria-haspopup="menu"
        aria-expanded={panel === "more"}
        onClick={() => toggle("more")}
        aria-label="Mais opções da nota"
        title="Mais opções"
      >
        <Ellipsis aria-hidden="true" size={18} strokeWidth={1.5} />
      </button>
      {panel === "more" ? (
        <Floating anchorRef={moreRef} label="Opções da nota" width={276} align="end" onClose={close}>
          <button type="button" role="menuitem" className="nt-menu-item" onClick={() => { close(); void copyNoteLink(note); }}>
            <Link2 aria-hidden="true" {...ICON} />
            Copiar link
          </button>
          <button
            type="button"
            role="menuitem"
            className="nt-menu-item"
            onClick={() => {
              close();
              void toggleFavorite(note.id, !favorite);
            }}
          >
            <Star aria-hidden="true" {...ICON} />
            {favorite ? "Tirar dos favoritos" : "Favoritar"}
          </button>
          <div className="nt-menu-sep" />
          <LiveColorPicker value={liveColor} onPick={setLiveColor} />
          {mine ? (
            <>
              <div className="nt-menu-sep" />
              <button
                type="button"
                role="menuitem"
                className="nt-menu-item"
                data-tone="danger"
                onClick={() => (confirmDelete ? void removeNote(note.id) : setConfirmDelete(true))}
              >
                <Trash2 aria-hidden="true" {...ICON} />
                {confirmDelete ? "Clique de novo para apagar" : "Apagar nota"}
              </button>
            </>
          ) : null}
        </Floating>
      ) : null}
    </div>
  );
};
