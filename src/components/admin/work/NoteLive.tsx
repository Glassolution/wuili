import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { DRAW_TOOLS, strokePath } from "@/components/admin/work/drawingHooks";
import { LIVE_COLORS, useNotePeers, type LiveColor, type LivePeer, type NoteLive } from "@/components/admin/work/liveHooks";
import type { NoteDrawColor, NoteDrawTool, NoteStroke } from "@/lib/adminWork";

type PeerInk = { id: string; tool: NoteDrawTool; color: NoteDrawColor; points: number[] };
type PeerCursor = { x: number; y: number; visible: boolean; ink: PeerInk | null };

/** O traço do sócio termina e o pronto chega logo depois; se não chegar, some depois disso. */
const INK_GRACE = 1500;

const colorStyle = (color: LiveColor) => ({ "--nt-live": LIVE_COLORS[color].hex }) as CSSProperties;

/**
 * Cursores do sócio por cima da nota (seta e nome na cor dele, sem borda) e o
 * traço que ele está fazendo. Também manda o seu mouse para ele. Fica na
 * mesma camada do desenho: px a partir do canto da coluna do texto.
 */
export const NoteLiveLayer = ({ live, noteId, strokes }: { live: NoteLive; noteId: string; strokes: NoteStroke[] }) => {
  const ref = useRef<HTMLDivElement>(null);
  const peers = useNotePeers(noteId);
  const [cursors, setCursors] = useState<Record<string, PeerCursor>>({});
  const liveRef = useRef(live);
  liveRef.current = live;

  // o que chega do sócio
  useEffect(() => {
    const timers = new Map<string, number>();
    const stop = liveRef.current.onCursor((cursor) => {
      setCursors((current) => {
        const previous = current[cursor.tab];
        if ("hide" in cursor) return previous ? { ...current, [cursor.tab]: { ...previous, visible: false } } : current;
        let ink = previous?.ink ?? null;
        const piece = cursor.ink;
        if (piece) {
          window.clearTimeout(timers.get(cursor.tab));
          const kept = ink && ink.id === piece.id && piece.from > 0 ? ink.points.slice(0, piece.from) : [];
          ink = { id: piece.id, tool: piece.tool, color: piece.color, points: [...kept, ...piece.points] };
        } else if (ink && !timers.has(cursor.tab)) {
          const id = ink.id;
          timers.set(
            cursor.tab,
            window.setTimeout(() => {
              timers.delete(cursor.tab);
              setCursors((now) => {
                const entry = now[cursor.tab];
                return entry?.ink?.id === id ? { ...now, [cursor.tab]: { ...entry, ink: null } } : now;
              });
            }, INK_GRACE),
          );
        }
        return { ...current, [cursor.tab]: { x: cursor.x, y: cursor.y, visible: true, ink } };
      });
    });
    return () => {
      stop();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  // o seu mouse, para o sócio
  useEffect(() => {
    if (!live.enabled) return;
    let last: { x: number; y: number } | null = null;
    const report = () => {
      const layer = ref.current;
      const page = layer?.closest(".nt-page");
      if (!layer || !page || !last) return;
      const box = page.getBoundingClientRect();
      if (last.x < box.left || last.x > box.right || last.y < box.top || last.y > box.bottom) {
        liveRef.current.hide();
        return;
      }
      const origin = layer.getBoundingClientRect();
      liveRef.current.move(last.x - origin.left, last.y - origin.top);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      last = { x: event.clientX, y: event.clientY };
      report();
    };
    const onLeave = () => {
      last = null;
      liveRef.current.hide();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onLeave();
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    // a página rolou com o mouse parado: o lugar dele no texto mudou
    document.addEventListener("scroll", report, { capture: true, passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("scroll", report, { capture: true });
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      liveRef.current.hide();
    };
  }, [live.enabled]);

  if (peers.length === 0) return null;
  const done = new Set(strokes.map((stroke) => stroke.id).filter(Boolean));

  return (
    <div ref={ref} className="nt-live-layer" aria-hidden="true">
      <svg className="nt-draw-svg">
        {peers.map((peer) => {
          const ink = cursors[peer.tab]?.ink;
          if (!ink || done.has(ink.id)) return null;
          return (
            <path
              key={peer.tab}
              d={strokePath(ink.points)}
              className="nt-draw-stroke"
              data-tool={ink.tool}
              style={{
                stroke: `var(--nt-draw-${ink.color})`,
                strokeWidth: DRAW_TOOLS[ink.tool].width,
                opacity: DRAW_TOOLS[ink.tool].opacity,
              }}
            />
          );
        })}
      </svg>
      {peers.map((peer) => {
        const cursor = cursors[peer.tab];
        if (!cursor?.visible) return null;
        return (
          <div
            key={peer.tab}
            className="nt-live-cursor"
            style={{ ...colorStyle(peer.color), transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
          >
            <svg className="nt-live-arrow" width="20" height="20" viewBox="0 0 20 20">
              <path d="M3 2.5 17.2 8.4 10.6 10.4 8.4 17.2Z" />
            </svg>
            <span className="nt-live-name">{peer.name}</span>
          </div>
        );
      })}
    </div>
  );
};

/** Bolinhas de quem mais está com a nota aberta, na barra de cima. */
export const NoteLiveFaces = ({ noteId }: { noteId: string }) => {
  const peers = useNotePeers(noteId);
  const people: LivePeer[] = [];
  for (const peer of peers) if (!people.some((person) => person.userId === peer.userId)) people.push(peer);
  if (people.length === 0) return null;
  const names = people.map((person) => person.name).join(", ");
  return (
    <div className="nt-live-faces" role="img" aria-label={`Também nesta nota agora: ${names}`} title={`Nesta nota agora: ${names}`}>
      {people.slice(0, 4).map((person) => (
        <span key={person.userId} className="nt-live-face" style={colorStyle(person.color)}>
          {person.name.charAt(0).toUpperCase()}
        </span>
      ))}
    </div>
  );
};

/** Escolha da sua cor (no "…" da nota). */
export const LiveColorPicker = ({ value, onPick }: { value: LiveColor; onPick: (color: LiveColor) => void }) => (
  <>
    <p className="nt-menu-label">Sua cor ao vivo</p>
    <div className="nt-swatches" role="radiogroup" aria-label="Sua cor ao vivo">
      {(Object.keys(LIVE_COLORS) as LiveColor[]).map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={LIVE_COLORS[color].label}
          title={LIVE_COLORS[color].label}
          className="nt-swatch"
          style={{ background: LIVE_COLORS[color].hex }}
          onClick={() => onPick(color)}
        >
          {value === color ? <Check aria-hidden="true" size={12} strokeWidth={3} /> : null}
        </button>
      ))}
    </div>
    <p className="nt-live-hint">Numa nota pública, o sócio vê o seu cursor e o seu nome nesta cor.</p>
  </>
);
