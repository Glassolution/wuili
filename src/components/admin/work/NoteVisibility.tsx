import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, Lock, Users } from "lucide-react";
import { useSetVisibility } from "@/components/admin/work/noteHooks";
import type { WorkNote } from "@/lib/adminWork";

const OPTIONS = [
  { isPublic: false, label: "Privada", hint: "Só você vê", Icon: Lock },
  { isPublic: true, label: "Pública", hint: "Os sócios veem e editam", Icon: Users },
] as const;

/**
 * Painel flutuante colado no botão que o chamou. Fica em position: fixed
 * porque a sidebar rola e cortaria um menu absoluto. align "end": encosta a
 * borda direita no botão (para os botões do canto direito da barra de cima).
 */
export const Floating = ({
  anchorRef,
  label,
  width = 240,
  align = "start",
  role = "menu",
  onClose,
  children,
}: {
  anchorRef: RefObject<HTMLElement>;
  label: string;
  width?: number;
  align?: "start" | "end";
  role?: "menu" | "dialog";
  onClose: () => void;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const wanted = align === "end" ? anchor.right - width : anchor.left;
    setPos({ top: anchor.bottom + 4, left: Math.max(8, Math.min(wanted, window.innerWidth - width - 8)) });
  }, [anchorRef, align, width]);

  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !anchorRef.current?.contains(target)) onClose();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("button, input")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchorRef, onClose]);

  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className="nt-menu nt-menu-fixed"
      style={pos ? { top: pos.top, left: pos.left, width } : { visibility: "hidden", width }}
    >
      {children}
    </div>
  );
};

/** Opções Privada / Pública (com ✓ na atual, quando há uma). */
export const VisibilityOptions = ({ value, onPick }: { value?: boolean; onPick: (isPublic: boolean) => void }) => (
  <>
    {OPTIONS.map(({ isPublic, label, hint, Icon }) => (
      <button
        key={label}
        type="button"
        role="menuitemradio"
        aria-checked={value === isPublic}
        className="nt-menu-item"
        onClick={() => onPick(isPublic)}
      >
        <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
        <span className="flex-1">
          {label}
          <span className="nt-menu-sub">{hint}</span>
        </span>
        {value === isPublic ? <Check aria-hidden="true" size={14} strokeWidth={2} /> : null}
      </button>
    ))}
  </>
);

/** Menu "Privada / Pública": na hora de criar e na etiqueta da nota. */
export const VisibilityMenu = ({
  anchorRef,
  title,
  value,
  onPick,
  onClose,
}: {
  anchorRef: RefObject<HTMLElement>;
  title: string;
  value?: boolean;
  onPick: (isPublic: boolean) => void;
  onClose: () => void;
}) => (
  <Floating anchorRef={anchorRef} label={title} onClose={onClose}>
    <p className="nt-menu-label">{title}</p>
    <VisibilityOptions value={value} onPick={onPick} />
  </Floating>
);

/**
 * Etiqueta "Privada" / "Pública" ao lado do nome da nota na barra de cima.
 * Quem criou clica e troca; para o sócio, mostra de quem é a nota pública.
 */
export const NoteVisibilityChip = ({ note, mine, ownerName }: { note: WorkNote; mine: boolean; ownerName: string }) => {
  const setVisibility = useSetVisibility();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const isPublic = !!note.is_public;
  const Icon = isPublic ? Users : Lock;
  const label = isPublic ? (mine ? "Pública" : `Pública, de ${ownerName}`) : "Privada";

  if (!mine) {
    return (
      <span className="nt-crumb nt-visibility">
        <Icon aria-hidden="true" size={12} strokeWidth={1.75} />
        <span>{label}</span>
      </span>
    );
  }

  const pick = (next: boolean) => {
    setOpen(false);
    void setVisibility(note, next);
  };

  return (
    <>
      <button
        ref={ref}
        type="button"
        className="nt-crumb nt-visibility"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Quem vê esta nota"
        onClick={() => setOpen((current) => !current)}
      >
        <Icon aria-hidden="true" size={12} strokeWidth={1.75} />
        <span>{label}</span>
      </button>
      {open ? (
        <VisibilityMenu anchorRef={ref} title="Quem vê esta nota" value={isPublic} onPick={pick} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
};
