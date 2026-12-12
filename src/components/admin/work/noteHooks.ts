import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { veloToast as toast } from "@/components/ui/velo-toast";
import {
  WORK_ROOT,
  createNote,
  deleteNote,
  isWorkNotInstalled,
  noteLink,
  setNoteFavorite,
  updateNote,
  workKeys,
  type NoteTranslation,
  type WorkNote,
} from "@/lib/adminWork";

/** Cria a nota (privada ou pública) e abre a página dela. */
export const useCreateNote = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  const create = async (isPublic: boolean) => {
    if (creating) return;
    setCreating(true);
    try {
      const created = await createNote({ isPublic });
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) => [...(current ?? []), created]);
      navigate(`${WORK_ROOT}/notas?id=${created.id}`);
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error(isWorkNotInstalled(error) ? "As notas ainda não estão no banco" : "Não deu para criar a nota");
    } finally {
      setCreating(false);
    }
  };

  return { creating, create };
};

/** Troca quem vê a nota, já na tela, e volta se o banco recusar. */
export const useSetVisibility = () => {
  const queryClient = useQueryClient();
  return async (note: WorkNote, next: boolean) => {
    const current = !!note.is_public;
    if (next === current) return true;
    const patch = (value: boolean) =>
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (list) =>
        list?.map((item) => (item.id === note.id ? { ...item, is_public: value } : item)),
      );
    patch(next);
    try {
      await updateNote(note.id, { is_public: next });
      toast.success(next ? "Agora os sócios veem esta nota" : "Agora só você vê esta nota");
      return true;
    } catch (error) {
      console.error("[admin-work]", error);
      patch(current);
      toast.error("Não deu para mudar quem vê a nota");
      return false;
    }
  };
};

/**
 * Tradução que está na tela (o botão fica na barra de cima, o texto na
 * página): guardada no cache do react-query, por nota, sem ir ao banco.
 */
export const useNoteTranslation = (noteId: string) => {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: workKeys.translation(noteId),
    queryFn: () => null as NoteTranslation | null,
    initialData: null as NoteTranslation | null,
    staleTime: Infinity,
  });
  const set = (value: NoteTranslation | null) => queryClient.setQueryData(workKeys.translation(noteId), value);
  return [data, set] as const;
};

/** Copia o link da nota; avisa quando ela é privada (o sócio não abre). */
export const copyNoteLink = async (note: WorkNote) => {
  try {
    await navigator.clipboard.writeText(noteLink(note.id));
    if (note.is_public) toast.success("Link copiado. Mande para o seu sócio.");
    else toast.success("Link copiado. A nota é privada: deixe pública para o sócio abrir.");
  } catch {
    toast.error("Não deu para copiar o link");
  }
};

/** Estrela: entra e sai dos favoritos já na tela, e volta se o banco recusar. */
export const useToggleFavorite = () => {
  const queryClient = useQueryClient();
  return async (noteId: string, favorite: boolean) => {
    const apply = (on: boolean) =>
      queryClient.setQueryData<string[]>(workKeys.favorites, (list) => {
        const rest = (list ?? []).filter((id) => id !== noteId);
        return on ? [...rest, noteId] : rest;
      });
    apply(favorite);
    try {
      await setNoteFavorite(noteId, favorite);
    } catch (error) {
      console.error("[admin-work]", error);
      apply(!favorite);
      toast.error(isWorkNotInstalled(error) ? "Os favoritos ainda não estão no banco" : "Não deu para mudar o favorito");
    }
  };
};

/** Apaga a nota (só quem criou) e volta para o Início do Work. */
export const useDeleteNote = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async (noteId: string) => {
    try {
      await deleteNote(noteId);
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (list) => list?.filter((item) => item.id !== noteId));
      queryClient.setQueryData<string[]>(workKeys.favorites, (list) => list?.filter((id) => id !== noteId));
      navigate(WORK_ROOT, { replace: true });
    } catch (error) {
      console.error("[admin-work]", error);
      toast.error("Não deu para apagar a nota");
    }
  };
};

/* barra de opções embaixo da nota: fixa (olhinho aberto) ou some enquanto você digita */

const TOOLBAR_KEY = "velo:admin-work-barra-fixa";
const TOOLBAR_EVENT = "velo:admin-work-barra";

const readPinned = () => {
  try {
    return window.localStorage.getItem(TOOLBAR_KEY) === "1";
  } catch {
    return false;
  }
};

const subscribePinned = (onChange: () => void) => {
  window.addEventListener(TOOLBAR_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(TOOLBAR_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

/** Olhinho da barra de cima: guardado neste navegador, vale para todas as notas. */
export const useToolbarPinned = () => {
  const pinned = useSyncExternalStore(subscribePinned, readPinned, () => false);
  const setPinned = (next: boolean) => {
    try {
      window.localStorage.setItem(TOOLBAR_KEY, next ? "1" : "0");
    } catch {
      // armazenamento bloqueado: não guarda a escolha
    }
    window.dispatchEvent(new Event(TOOLBAR_EVENT));
  };
  return [pinned, setPinned] as const;
};
