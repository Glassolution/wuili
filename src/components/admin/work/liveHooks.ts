import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { NoteDrawColor, NoteDrawTool, NoteStroke } from "@/lib/adminWork";
import type { TextSplice } from "@/lib/noteLiveText";

/**
 * Nota ao vivo: numa nota pública aberta pelos dois sócios, cada um vê o
 * cursor do outro (cor e nome) e a escrita e o desenho chegam na hora. Passa
 * por um canal privado do Realtime por nota (migration 0092); o texto e o
 * desenho continuam sendo salvos na nota como antes.
 */

/* ------------------------------- cor do cursor ------------------------------- */

export const LIVE_COLORS = {
  azul: { label: "Azul", hex: "#2f6fe4" },
  roxo: { label: "Roxo", hex: "#6f5ce8" },
  rosa: { label: "Rosa", hex: "#d6338a" },
  vermelho: { label: "Vermelho", hex: "#d83b3b" },
  laranja: { label: "Laranja", hex: "#e0601b" },
  verde: { label: "Verde", hex: "#1d8a52" },
  ciano: { label: "Ciano", hex: "#0f7f9c" },
  grafite: { label: "Grafite", hex: "#4b5563" },
} as const;

export type LiveColor = keyof typeof LIVE_COLORS;

const isLiveColor = (value: unknown): value is LiveColor => typeof value === "string" && value in LIVE_COLORS;

const COLOR_KEY = "velo:admin-work-cor";
const COLOR_EVENT = "velo:admin-work-cor";

const readColor = (): LiveColor | null => {
  try {
    const value = window.localStorage.getItem(COLOR_KEY);
    return isLiveColor(value) ? value : null;
  } catch {
    return null;
  }
};

const subscribeColor = (callback: () => void) => {
  window.addEventListener(COLOR_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(COLOR_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
};

/** Cor de quem ainda não escolheu: sai da conta, para cada sócio começar com uma. */
const defaultColor = (userId: string | undefined): LiveColor => {
  const keys = Object.keys(LIVE_COLORS) as LiveColor[];
  let hash = 0;
  for (const char of userId ?? "") hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return keys[hash % keys.length];
};

/** Sua cor no cursor e no nome que o sócio vê (guardada neste navegador). */
export const useLiveColor = (userId: string | undefined) => {
  const stored = useSyncExternalStore(subscribeColor, readColor, () => null);
  const color = stored ?? defaultColor(userId);
  const setColor = (next: LiveColor) => {
    try {
      window.localStorage.setItem(COLOR_KEY, next);
    } catch {
      // navegador sem localStorage: vale só até recarregar
    }
    window.dispatchEvent(new Event(COLOR_EVENT));
  };
  return [color, setColor] as const;
};

/* ------------------------------ quem está na nota ----------------------------- */

/** Uma aba aberta na nota por outra pessoa. */
export type LivePeer = { tab: string; userId: string; name: string; color: LiveColor };

const EMPTY: LivePeer[] = [];
const peersByNote = new Map<string, LivePeer[]>();
const peerListeners = new Set<() => void>();

const setPeers = (noteId: string, list: LivePeer[]) => {
  if (list.length) peersByNote.set(noteId, list);
  else peersByNote.delete(noteId);
  peerListeners.forEach((listener) => listener());
};

const subscribePeers = (callback: () => void) => {
  peerListeners.add(callback);
  return () => void peerListeners.delete(callback);
};

/** Quem mais está com a nota aberta agora (uma entrada por aba). */
export const useNotePeers = (noteId: string) =>
  useSyncExternalStore(subscribePeers, () => peersByNote.get(noteId) ?? EMPTY, () => EMPTY);

/* ---------------------------------- mensagens --------------------------------- */

/** Traço que o sócio está fazendo agora: chega em pedaços (`from` = onde o pedaço começa). */
export type LiveInk = { id: string; tool: NoteDrawTool; color: NoteDrawColor; from: number; points: number[] };
export type LiveCursor = { tab: string; x: number; y: number; ink: LiveInk | null } | { tab: string; hide: true };
export type LiveDrawOp =
  | { kind: "add"; stroke: NoteStroke }
  | { kind: "erase"; keys: string[] }
  | { kind: "set"; strokes: NoteStroke[] };
export type LiveField = "title" | "body";

type PresenceMeta = { user_id: string; name: string; color: LiveColor };

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isPoints = (value: unknown): value is number[] => Array.isArray(value) && value.every(isNumber);
const isTool = (value: unknown): value is NoteDrawTool => value === "pincel" || value === "lapis" || value === "marca";
const isDrawColor = (value: unknown): value is NoteDrawColor =>
  typeof value === "string" && ["ink", "red", "orange", "yellow", "green", "blue", "purple"].includes(value);
export const isStroke = (value: unknown): value is NoteStroke =>
  isRecord(value) && isTool(value.tool) && isDrawColor(value.color) && isPoints(value.points) && value.points.length >= 2;

/** O que chega pelo canal vem de outra aba: confere o formato antes de usar. */
const readCursor = (payload: unknown): LiveCursor | null => {
  if (!isRecord(payload) || typeof payload.tab !== "string") return null;
  if (payload.hide === true) return { tab: payload.tab, hide: true };
  if (!isNumber(payload.x) || !isNumber(payload.y)) return null;
  const ink = payload.ink;
  const validInk =
    isRecord(ink) && typeof ink.id === "string" && isTool(ink.tool) && isDrawColor(ink.color) && isNumber(ink.from) && isPoints(ink.points)
      ? { id: ink.id, tool: ink.tool, color: ink.color, from: ink.from, points: ink.points }
      : null;
  return { tab: payload.tab, x: payload.x, y: payload.y, ink: validInk };
};

const readText = (payload: unknown): { field: LiveField; op: TextSplice } | null => {
  if (!isRecord(payload) || (payload.field !== "title" && payload.field !== "body") || !isRecord(payload.op)) return null;
  const { pos, del, ins, before, after } = payload.op;
  if (!isNumber(pos) || [del, ins, before, after].some((part) => typeof part !== "string")) return null;
  return { field: payload.field, op: { pos, del: del as string, ins: ins as string, before: before as string, after: after as string } };
};

const readDraw = (payload: unknown): LiveDrawOp | null => {
  if (!isRecord(payload) || !isRecord(payload.op)) return null;
  const op = payload.op;
  if (op.kind === "add" && isStroke(op.stroke)) return { kind: "add", stroke: op.stroke };
  if (op.kind === "erase" && Array.isArray(op.keys) && op.keys.every((key) => typeof key === "string")) {
    return { kind: "erase", keys: op.keys as string[] };
  }
  if (op.kind === "set" && Array.isArray(op.strokes) && op.strokes.every(isStroke)) return { kind: "set", strokes: op.strokes };
  return null;
};

/* ------------------------------------ canal ------------------------------------ */

const CURSOR_EVERY = 40;
let warned = false;

export type NoteLive = ReturnType<typeof useNoteLive>;

/**
 * Canal ao vivo de uma nota. Só liga em nota pública. Sem a migration 0092 o
 * canal é recusado e a nota continua funcionando como antes (sem cursores).
 */
export const useNoteLive = ({
  noteId,
  enabled,
  me,
  onText,
  onDraw,
}: {
  noteId: string;
  enabled: boolean;
  /** você: conta, nome e cor; `selfIds` = suas contas (as suas outras abas não aparecem) */
  me: { userId: string; name: string; color: LiveColor; selfIds: string[] };
  onText: (field: LiveField, op: TextSplice) => void;
  onDraw: (op: LiveDrawOp) => void;
}) => {
  const tab = useMemo(() => Math.random().toString(36).slice(2, 10), []);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const ready = useRef(false);
  const handlers = useRef({ onText, onDraw });
  handlers.current = { onText, onDraw };
  const meRef = useRef(me);
  meRef.current = me;
  const cursorListeners = useRef(new Set<(cursor: LiveCursor) => void>());
  // último lugar do mouse e traço em andamento, para mandar no máximo a cada 40 ms
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const ink = useRef<Omit<LiveInk, "from"> | null>(null);
  const inkSent = useRef(0);
  const throttle = useRef<{ timer?: number; last: number }>({ last: 0 });

  const send = (event: string, payload: Record<string, unknown>) => {
    const channel = channelRef.current;
    if (!channel || !ready.current) return;
    void channel.send({ type: "broadcast", event, payload: { tab, ...payload } });
  };

  const flushCursor = () => {
    window.clearTimeout(throttle.current.timer);
    throttle.current = { last: Date.now() };
    const at = pointer.current;
    if (!at) return;
    const current = ink.current;
    let piece: LiveInk | null = null;
    if (current) {
      // manda só os pontos novos do traço (o resto o sócio já tem)
      const from = Math.min(inkSent.current, current.points.length);
      piece = { ...current, from, points: current.points.slice(from) };
      inkSent.current = current.points.length;
    }
    send("cursor", { x: Math.round(at.x), y: Math.round(at.y), ink: piece });
  };

  const queueCursor = () => {
    if (!ready.current) return;
    const wait = CURSOR_EVERY - (Date.now() - throttle.current.last);
    if (wait <= 0) flushCursor();
    else if (!throttle.current.timer) throttle.current.timer = window.setTimeout(flushCursor, wait);
  };

  useEffect(() => {
    if (!enabled) return;
    const channel = supabase.channel(`admin-work-note:${noteId}`, { config: { private: true, presence: { key: tab } } });
    const track = () => {
      const { userId, name, color } = meRef.current;
      void channel.track({ user_id: userId, name, color } satisfies PresenceMeta);
    };
    channel
      .on("presence", { event: "sync" }, () => {
        const self = meRef.current.selfIds;
        const list: LivePeer[] = [];
        // cada aba vem com o que mandou no track(); confere antes de usar
        const state = channel.presenceState() as Record<string, Array<Partial<Record<keyof PresenceMeta, unknown>>>>;
        for (const [key, metas] of Object.entries(state)) {
          const meta = metas[0];
          if (!meta || key === tab || typeof meta.user_id !== "string" || self.includes(meta.user_id)) continue;
          const name = typeof meta.name === "string" && meta.name.trim() ? meta.name.trim().slice(0, 40) : "Sócio";
          list.push({ tab: key, userId: meta.user_id, name, color: isLiveColor(meta.color) ? meta.color : "azul" });
        }
        setPeers(noteId, list);
      })
      .on("broadcast", { event: "cursor" }, ({ payload }) => {
        const cursor = readCursor(payload);
        if (cursor) cursorListeners.current.forEach((listener) => listener(cursor));
      })
      .on("broadcast", { event: "text" }, ({ payload }) => {
        const text = readText(payload);
        if (text) handlers.current.onText(text.field, text.op);
      })
      .on("broadcast", { event: "draw" }, ({ payload }) => {
        const op = readDraw(payload);
        if (op) handlers.current.onDraw(op);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          ready.current = true;
          track();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          ready.current = false;
          if (!warned) {
            warned = true;
            console.warn("[admin-work] nota ao vivo indisponível (falta a migration 0092?)", status);
          }
        }
      });
    channelRef.current = channel;
    return () => {
      ready.current = false;
      channelRef.current = null;
      window.clearTimeout(throttle.current.timer);
      setPeers(noteId, EMPTY);
      void supabase.removeChannel(channel);
    };
  }, [enabled, noteId, tab]);

  // trocou a cor (ou o nome chegou): o sócio vê na hora
  useEffect(() => {
    if (ready.current) void channelRef.current?.track({ user_id: me.userId, name: me.name, color: me.color } satisfies PresenceMeta);
  }, [me.userId, me.name, me.color]);

  return {
    enabled,
    /** mouse em cima da página, em px a partir do canto da coluna do texto */
    move: (x: number, y: number) => {
      pointer.current = { x, y };
      queueCursor();
    },
    /** mouse saiu da página (ou da janela) */
    hide: () => {
      if (!pointer.current) return;
      pointer.current = null;
      window.clearTimeout(throttle.current.timer);
      throttle.current = { last: Date.now() };
      send("cursor", { hide: true });
    },
    /** traço em andamento (null quando termina) */
    setInk: (next: Omit<LiveInk, "from"> | null) => {
      if (!next || next.id !== ink.current?.id) inkSent.current = 0;
      ink.current = next;
      queueCursor();
    },
    sendText: (field: LiveField, op: TextSplice) => send("text", { field, op }),
    sendDraw: (op: LiveDrawOp) => send("draw", { op }),
    onCursor: (listener: (cursor: LiveCursor) => void) => {
      cursorListeners.current.add(listener);
      return () => void cursorListeners.current.delete(listener);
    },
  };
};
