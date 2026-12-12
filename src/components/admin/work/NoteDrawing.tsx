import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Brush, Check, Ellipsis, Eraser, Highlighter, Pencil, Smile, Trash2, Undo2 } from "lucide-react";
import { Floating } from "@/components/admin/work/NoteVisibility";
import { DRAW_COLORS, DRAW_TOOLS, newStrokeId, strokePath, type DrawMode, type NoteDrawing } from "@/components/admin/work/drawingHooks";
import type { NoteLive } from "@/components/admin/work/liveHooks";
import type { NoteDrawColor, NoteDrawTool } from "@/lib/adminWork";

const MIN_STEP = 1.5;
const round = (value: number) => Math.round(value * 10) / 10;

/**
 * Camada do desenho, por cima da página inteira da nota. Os traços ficam
 * sempre à vista; com uma caneta ou a borracha escolhida, ela passa a receber
 * o mouse (e a caneta da mesa digitalizadora) e o texto fica parado embaixo.
 */
export const NoteDrawLayer = ({ drawing, live }: { drawing: NoteDrawing; live?: NoteLive }) => {
  const { strokes, mode, colors } = drawing;
  const layerRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<SVGPathElement>(null);
  const points = useRef<number[] | null>(null);
  const strokeId = useRef("");
  const erasing = useRef(false);
  const drawingRef = useRef(drawing);
  drawingRef.current = drawing;

  // ⌘Z desfaz e Esc volta a escrever, enquanto uma ferramenta está ativa
  useEffect(() => {
    if (!mode) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(input|textarea)$/i.test(target.tagName)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        drawingRef.current.undo();
      } else if (event.key === "Escape" && !document.querySelector(".nt-menu-fixed")) {
        drawingRef.current.setMode(null);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mode]);

  const at = (event: { clientX: number; clientY: number }) => {
    const box = layerRef.current?.getBoundingClientRect();
    return box ? [round(event.clientX - box.left), round(event.clientY - box.top)] : [0, 0];
  };

  const paintLive = () => {
    if (!points.current) return;
    liveRef.current?.setAttribute("d", strokePath(points.current));
    // o sócio vê o traço nascendo
    if (mode && mode !== "borracha") live?.setInk({ id: strokeId.current, tool: mode, color: colors[mode], points: points.current });
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !mode) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const [x, y] = at(event);
    if (mode === "borracha") {
      erasing.current = true;
      drawing.beginErase();
      drawing.eraseAt(x, y);
      return;
    }
    points.current = [x, y];
    strokeId.current = newStrokeId();
    const tool = DRAW_TOOLS[mode];
    const live = liveRef.current;
    if (live) {
      live.dataset.tool = mode;
      live.style.stroke = `var(--nt-draw-${colors[mode]})`;
      live.style.strokeWidth = String(tool.width);
      live.style.opacity = String(tool.opacity);
    }
    paintLive();
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!erasing.current && !points.current) return;
    // pontos que o navegador juntou entre um quadro e outro: traço mais liso
    const native = event.nativeEvent;
    const samples = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [native];
    for (const sample of samples.length ? samples : [native]) {
      const [x, y] = at(sample);
      if (erasing.current) {
        drawing.eraseAt(x, y);
        continue;
      }
      const list = points.current;
      if (!list) break;
      const lastX = list[list.length - 2];
      const lastY = list[list.length - 1];
      if (Math.hypot(x - lastX, y - lastY) >= MIN_STEP) list.push(x, y);
    }
    paintLive();
  };

  const up = () => {
    if (erasing.current) {
      erasing.current = false;
      drawing.endErase();
      return;
    }
    const list = points.current;
    points.current = null;
    liveRef.current?.setAttribute("d", "");
    live?.setInk(null);
    if (list && mode && mode !== "borracha") {
      drawing.addStroke({ id: strokeId.current, tool: mode, color: colors[mode], points: list });
    }
  };

  return (
    <div ref={layerRef} className="nt-draw-layer">
      <svg className="nt-draw-svg" aria-hidden="true">
        {strokes.map((stroke, index) => (
          <path
            key={stroke.id ?? index}
            d={strokePath(stroke.points)}
            className="nt-draw-stroke"
            data-tool={stroke.tool}
            style={{
              stroke: `var(--nt-draw-${stroke.color})`,
              strokeWidth: DRAW_TOOLS[stroke.tool].width,
              opacity: DRAW_TOOLS[stroke.tool].opacity,
            }}
          />
        ))}
        <path ref={liveRef} className="nt-draw-stroke" d="" />
      </svg>
      {mode ? (
        <div
          className="nt-draw-capture"
          data-mode={mode}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
      ) : null}
    </div>
  );
};

/* ----------------------------------- emojis ----------------------------------- */

const EMOJIS: Array<{ label: string; list: string[] }> = [
  {
    label: "Rostos",
    list: ["😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤩", "🥳", "🤔", "🤨", "😐", "😴", "😮", "😢", "😭", "😤", "😡", "🤯", "😱", "🥲", "🙃", "😬", "🤝"],
  },
  {
    label: "Gestos",
    list: ["👍", "👎", "👏", "🙌", "🙏", "💪", "👀", "👋", "✌️", "🤞", "👌", "🤙", "☝️", "👉", "👈", "✍️"],
  },
  {
    label: "Trabalho",
    list: ["📌", "📍", "📎", "📝", "📅", "📆", "🗓️", "⏰", "⏳", "💡", "🔥", "🚀", "🎯", "📈", "📉", "📊", "💰", "💸", "🧾", "📦", "🛒", "🏷️", "📣", "💬", "📞", "📧", "🔗", "🔒", "🧠", "⚙️", "🛠️", "🏆"],
  },
  {
    label: "Símbolos",
    list: ["✅", "☑️", "✔️", "❌", "⚠️", "❗", "❓", "⭐", "🌟", "✨", "❤️", "🧡", "💛", "💚", "💙", "💜", "🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "⚫", "⚪", "➡️", "⬅️", "⬆️", "⬇️", "🔝", "🆕", "💯", "🎉"],
  },
];

const TOOL_ICONS: Record<NoteDrawTool | "borracha", typeof Brush> = {
  pincel: Brush,
  lapis: Pencil,
  marca: Highlighter,
  borracha: Eraser,
};

const TOOL_ORDER: Array<NoteDrawTool | "borracha"> = ["pincel", "lapis", "marca", "borracha"];

/** Teclas da barra (com o olhinho fechado e sem estar escrevendo). */
const TOOL_KEYS: Record<NoteDrawTool | "borracha", string> = { pincel: "r", lapis: "l", marca: "m", borracha: "e" };
const EMOJI_KEY = "h";

/** Está escrevendo em algum campo (ou com uma janela por cima)? Aí a tecla é texto, não atalho. */
const keyIsForText = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null;
  if (target && (/^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable)) return true;
  return !!document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]');
};

const toolLabel = (mode: NoteDrawTool | "borracha") => (mode === "borracha" ? "Borracha" : DRAW_TOOLS[mode].label);

const hintFor = (mode: DrawMode) => {
  if (!mode) return "Escolha uma opção";
  if (mode === "borracha") return "Passe a borracha nos traços · Esc volta a escrever";
  return `${toolLabel(mode)} ativo: desenhe na nota · Esc volta a escrever`;
};

/**
 * Barra embaixo da nota (como o "Escolha uma opção" do Notion): pincel, lápis,
 * marca-texto, borracha, emojis e "…" (cor, desfazer, apagar o desenho).
 */
export const NoteToolbar = ({
  drawing,
  pinned,
  typing,
  onEmoji,
}: {
  drawing: NoteDrawing;
  /**
   * olhinho aberto: a barra fica sempre à vista. Fechado: a barra some e
   * R, L, M, E e H fazem o trabalho dela quando você não está escrevendo
   */
  pinned: boolean;
  /** começou a digitar: fecha o que estava aberto na barra */
  typing: boolean;
  onEmoji: (emoji: string) => void;
}) => {
  const { mode, setMode, colors, setColor, strokes, canUndo, undo, clear } = drawing;
  const [panel, setPanel] = useState<"emoji" | "more" | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const emojiRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);

  const shortcuts = !pinned;
  // com o olhinho fechado, a barra só aparece enquanto está em uso (caneta ativa ou emojis abertos)
  const visible = pinned || mode !== null || panel !== null;

  // voltou a digitar: fecha o que estava aberto na barra
  useEffect(() => {
    if (typing) setPanel(null);
  }, [typing]);

  const close = () => {
    setPanel(null);
    setConfirmClear(false);
  };

  // atalhos de uma tecla: R pincel, L lápis, M marca-texto, E borracha, H emojis (de novo = desliga)
  const keysRef = useRef({ mode, setMode, panel });
  keysRef.current = { mode, setMode, panel };
  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.isComposing) return;
      const key = event.key.toLowerCase();
      const tool = TOOL_ORDER.find((item) => TOOL_KEYS[item] === key);
      if (!tool && key !== EMOJI_KEY) return;
      if (keyIsForText(event)) return;
      const current = keysRef.current;
      // outro menu aberto (Compartilhar, Traduzir…): a tecla é dele
      if (document.querySelector(".nt-menu-fixed") && current.panel === null) return;
      event.preventDefault();
      setConfirmClear(false);
      if (key === EMOJI_KEY) {
        setPanel(current.panel === "emoji" ? null : "emoji");
        return;
      }
      setPanel(null);
      if (tool) current.setMode(current.mode === tool ? null : tool);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcuts]);

  // a cor vale para a caneta ativa; sem caneta ativa, para o pincel e o lápis
  const colorTool: NoteDrawTool = mode && mode !== "borracha" ? mode : "lapis";
  const pickColor = (color: NoteDrawColor) => {
    if (mode && mode !== "borracha") setColor(mode, color);
    else {
      setColor("lapis", color);
      setColor("pincel", color);
    }
  };

  return (
    <div className="nt-note-toolbar" data-hidden={visible ? undefined : ""} aria-hidden={visible ? undefined : true}>
      <p className="nt-note-toolbar-label">{hintFor(mode)}</p>
      <div className="nt-note-toolbar-row" role="toolbar" aria-label="Opções da nota">
        {TOOL_ORDER.map((tool) => {
          const Icon = TOOL_ICONS[tool];
          const active = mode === tool;
          return (
            <button
              key={tool}
              type="button"
              className="nt-option"
              aria-pressed={active}
              tabIndex={visible ? undefined : -1}
              title={shortcuts ? `${toolLabel(tool)} (tecla ${TOOL_KEYS[tool].toUpperCase()})` : undefined}
              aria-keyshortcuts={shortcuts ? TOOL_KEYS[tool].toUpperCase() : undefined}
              onClick={() => setMode(active ? null : tool)}
            >
              <Icon aria-hidden="true" size={15} strokeWidth={1.75} />
              {toolLabel(tool)}
              {tool !== "borracha" ? (
                <span className="nt-option-dot" aria-hidden="true" style={{ background: `var(--nt-draw-${colors[tool]})` }} />
              ) : null}
            </button>
          );
        })}
        <button
          ref={emojiRef}
          type="button"
          className="nt-option"
          aria-haspopup="dialog"
          aria-expanded={panel === "emoji"}
          tabIndex={visible ? undefined : -1}
          title={shortcuts ? `Emoji (tecla ${EMOJI_KEY.toUpperCase()})` : undefined}
          aria-keyshortcuts={shortcuts ? EMOJI_KEY.toUpperCase() : undefined}
          onClick={() => setPanel((current) => (current === "emoji" ? null : "emoji"))}
        >
          <Smile aria-hidden="true" size={15} strokeWidth={1.75} />
          Emoji
        </button>
        <button
          ref={moreRef}
          type="button"
          className="nt-option nt-option-round"
          aria-label="Mais opções do desenho"
          title="Mais opções"
          aria-haspopup="menu"
          aria-expanded={panel === "more"}
          tabIndex={visible ? undefined : -1}
          onClick={() => {
            setConfirmClear(false);
            setPanel((current) => (current === "more" ? null : "more"));
          }}
        >
          <Ellipsis aria-hidden="true" size={16} strokeWidth={2} />
        </button>
      </div>

      {panel === "emoji" ? (
        <Floating anchorRef={emojiRef} label="Emojis" role="dialog" width={316} placement="above" onClose={close}>
          <div className="nt-emoji-scroll">
            {EMOJIS.map((group) => (
              <div key={group.label}>
                <p className="nt-menu-label">{group.label}</p>
                <div className="nt-emoji-grid">
                  {group.list.map((emoji) => (
                    <button key={emoji} type="button" className="nt-emoji" aria-label={emoji} onClick={() => onEmoji(emoji)}>
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Floating>
      ) : null}

      {panel === "more" ? (
        <Floating anchorRef={moreRef} label="Mais opções do desenho" width={248} placement="above" onClose={close}>
          <p className="nt-menu-label">Cor {mode && mode !== "borracha" ? `do ${toolLabel(mode).toLowerCase()}` : "das canetas"}</p>
          <div className="nt-swatches" role="radiogroup" aria-label="Cor">
            {(Object.keys(DRAW_COLORS) as NoteDrawColor[]).map((color) => (
              <button
                key={color}
                type="button"
                role="radio"
                aria-checked={colors[colorTool] === color}
                aria-label={DRAW_COLORS[color]}
                title={DRAW_COLORS[color]}
                className="nt-swatch"
                style={{ background: `var(--nt-draw-${color})` }}
                onClick={() => pickColor(color)}
              >
                {colors[colorTool] === color ? <Check aria-hidden="true" size={12} strokeWidth={3} /> : null}
              </button>
            ))}
          </div>
          <div className="nt-menu-sep" />
          <button type="button" role="menuitem" className="nt-menu-item" disabled={!canUndo} onClick={undo}>
            <Undo2 aria-hidden="true" size={16} strokeWidth={1.5} />
            <span className="flex-1">Desfazer o último traço</span>
            <kbd className="nt-kbd">⌘Z</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            className="nt-menu-item"
            data-tone="danger"
            disabled={strokes.length === 0}
            onClick={() => {
              if (!confirmClear) {
                setConfirmClear(true);
                return;
              }
              clear();
              close();
            }}
          >
            <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} />
            {confirmClear ? "Clique de novo para apagar" : "Apagar o desenho"}
          </button>
        </Floating>
      ) : null}
    </div>
  );
};
