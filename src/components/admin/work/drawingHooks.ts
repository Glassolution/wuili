import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { veloToast as toast } from "@/components/ui/velo-toast";
import {
  isDrawingNotInstalled,
  saveNoteDrawing,
  workKeys,
  type NoteDrawColor,
  type NoteDrawTool,
  type NoteStroke,
  type WorkNote,
} from "@/lib/adminWork";
import type { LiveDrawOp } from "@/components/admin/work/liveHooks";

/** Ferramenta da barra de baixo: uma das canetas, a borracha ou nenhuma (escrevendo). */
export type DrawMode = NoteDrawTool | "borracha" | null;

export const DRAW_TOOLS: Record<NoteDrawTool, { label: string; width: number; opacity: number }> = {
  pincel: { label: "Pincel", width: 6, opacity: 1 },
  lapis: { label: "Lápis", width: 2, opacity: 1 },
  marca: { label: "Marca-texto", width: 18, opacity: 0.35 },
};

export const DRAW_COLORS: Record<NoteDrawColor, string> = {
  ink: "Preto",
  red: "Vermelho",
  orange: "Laranja",
  yellow: "Amarelo",
  green: "Verde",
  blue: "Azul",
  purple: "Roxo",
};

const SAVE_DELAY = 800;
const HISTORY = 50;
const ERASER_RADIUS = 10;

/** Caminho suave pelos pontos (curvas pelos pontos do meio), como um traço de caneta. */
export const strokePath = (points: number[]) => {
  if (points.length < 2) return "";
  if (points.length < 4) return `M${points[0]} ${points[1]}l0.01 0`;
  let d = `M${points[0]} ${points[1]}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const midX = (points[i] + points[i + 2]) / 2;
    const midY = (points[i + 1] + points[i + 3]) / 2;
    d += `Q${points[i]} ${points[i + 1]} ${midX} ${midY}`;
  }
  return `${d}L${points[points.length - 2]} ${points[points.length - 1]}`;
};

const distanceToSegment = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

/** O traço passa perto do ponto da borracha? */
const touches = (stroke: NoteStroke, x: number, y: number) => {
  const reach = ERASER_RADIUS + DRAW_TOOLS[stroke.tool].width / 2;
  const p = stroke.points;
  if (p.length < 4) return Math.hypot(x - p[0], y - p[1]) <= reach;
  for (let i = 0; i < p.length - 2; i += 2) {
    if (distanceToSegment(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true;
  }
  return false;
};

/** Identidade do traço, para a borracha do sócio apagar o mesmo traço aqui (traços antigos não têm id). */
export const strokeKey = (stroke: NoteStroke) =>
  stroke.id ?? `${stroke.tool}|${stroke.color}|${stroke.points.length}|${stroke.points.slice(0, 4).join(",")}`;

export const newStrokeId = () => Math.random().toString(36).slice(2, 12);

/** Até onde o desenho desce (para a página crescer junto). */
export const drawingBottom = (strokes: NoteStroke[]) => {
  let bottom = 0;
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.points.length; i += 2) bottom = Math.max(bottom, stroke.points[i]);
  }
  return bottom;
};

/**
 * Desenho de uma nota: traços na tela, ferramenta e cor escolhidas, desfazer e
 * gravação no banco 0,8 s depois do último traço (e ao sair da nota).
 */
export const useNoteDrawing = (
  note: WorkNote,
  /** manda cada mudança para o sócio na hora (nota ao vivo) */
  live?: MutableRefObject<((op: LiveDrawOp) => void) | undefined>,
) => {
  const queryClient = useQueryClient();
  const [strokes, setStrokesState] = useState<NoteStroke[]>(note.drawing ?? []);
  const strokesRef = useRef(strokes);
  const [mode, setMode] = useState<DrawMode>(null);
  const [colors, setColors] = useState<Record<NoteDrawTool, NoteDrawColor>>({ pincel: "ink", lapis: "ink", marca: "yellow" });
  const [historySize, setHistorySize] = useState(0);
  const history = useRef<NoteStroke[][]>([]);
  const gesture = useRef<NoteStroke[] | null>(null);
  const pending = useRef(false);
  const timer = useRef<number>();
  // sem a migration 0091 o desenho fica só nesta tela: avisa uma vez e para de tentar
  const offline = useRef(false);

  const setStrokes = (next: NoteStroke[]) => {
    strokesRef.current = next;
    setStrokesState(next);
  };

  const flush = async () => {
    window.clearTimeout(timer.current);
    if (!pending.current || offline.current) return;
    pending.current = false;
    // nota apagada enquanto o desenho esperava: não há onde gravar
    if (!queryClient.getQueryData<WorkNote[]>(workKeys.notes)?.some((item) => item.id === note.id)) return;
    const drawing = strokesRef.current;
    try {
      const saved = await saveNoteDrawing(note.id, drawing);
      queryClient.setQueryData<WorkNote[]>(workKeys.notes, (current) =>
        current?.map((item) => (item.id === saved.id ? { ...item, drawing, updated_at: saved.updated_at } : item)),
      );
    } catch (error) {
      console.error("[admin-work]", error);
      if (isDrawingNotInstalled(error)) {
        offline.current = true;
        toast.error("O desenho ainda não fica salvo: falta aplicar a migration 0091 no banco");
      } else {
        pending.current = true;
        toast.error("Não deu para salvar o desenho");
      }
    }
  };

  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => void flushRef.current(), []);

  const schedule = () => {
    pending.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), SAVE_DELAY);
  };

  const remember = (previous: NoteStroke[]) => {
    history.current = [...history.current.slice(-(HISTORY - 1)), previous];
    setHistorySize(history.current.length);
  };

  // nota pública em que o sócio desenhou: traz o desenho novo, se você não
  // estiver no meio de um traço nem com algo por salvar
  useEffect(() => {
    if (!pending.current && !gesture.current) setStrokes(note.drawing ?? []);
  }, [note.drawing]);

  const addStroke = (stroke: NoteStroke) => {
    remember(strokesRef.current);
    setStrokes([...strokesRef.current, stroke]);
    schedule();
    live?.current?.({ kind: "add", stroke });
  };

  /** Borracha: começa a passada, apaga o que tocar e fecha a passada (um "desfazer" só). */
  const beginErase = () => {
    gesture.current = strokesRef.current;
  };
  const eraseAt = (x: number, y: number) => {
    const next = strokesRef.current.filter((stroke) => !touches(stroke, x, y));
    if (next.length !== strokesRef.current.length) setStrokes(next);
  };
  const endErase = () => {
    const before = gesture.current;
    gesture.current = null;
    if (before && before !== strokesRef.current) {
      remember(before);
      schedule();
      const left = new Set(strokesRef.current.map(strokeKey));
      live?.current?.({ kind: "erase", keys: before.map(strokeKey).filter((key) => !left.has(key)) });
    }
  };

  const undo = () => {
    const previous = history.current.pop();
    setHistorySize(history.current.length);
    if (!previous) return;
    setStrokes(previous);
    schedule();
    live?.current?.({ kind: "set", strokes: previous });
  };

  const clear = () => {
    if (strokesRef.current.length === 0) return;
    remember(strokesRef.current);
    setStrokes([]);
    schedule();
    live?.current?.({ kind: "set", strokes: [] });
  };

  /**
   * Mudança do sócio, ao vivo. Não salva (quem desenhou salva) e entra também
   * no seu "desfazer", para desfazer o seu traço não apagar o dele.
   */
  const applyRemote = (op: LiveDrawOp) => {
    if (op.kind === "add") {
      const key = strokeKey(op.stroke);
      if (strokesRef.current.some((stroke) => strokeKey(stroke) === key)) return;
      setStrokes([...strokesRef.current, op.stroke]);
      history.current = history.current.map((snapshot) => [...snapshot, op.stroke]);
    } else if (op.kind === "erase") {
      const gone = new Set(op.keys);
      const keep = (list: NoteStroke[]) => list.filter((stroke) => !gone.has(strokeKey(stroke)));
      setStrokes(keep(strokesRef.current));
      history.current = history.current.map(keep);
      if (gesture.current) gesture.current = keep(gesture.current);
    } else {
      setStrokes(op.strokes);
      history.current = [];
      setHistorySize(0);
    }
    // com algo seu por salvar, o que vai para o banco já leva o traço dele
  };

  const setColor = (tool: NoteDrawTool, color: NoteDrawColor) => setColors((current) => ({ ...current, [tool]: color }));

  return {
    strokes,
    mode,
    setMode,
    colors,
    setColor,
    canUndo: historySize > 0,
    addStroke,
    beginErase,
    eraseAt,
    endErase,
    undo,
    clear,
    applyRemote,
  };
};

export type NoteDrawing = ReturnType<typeof useNoteDrawing>;
