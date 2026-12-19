import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Ticket, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

const SUPPORT_URL = `https://wa.me/551152970385?text=${encodeURIComponent("Olá! Preciso de ajuda com minha conta na Velo.")}`;

/* Ícone do WhatsApp (desenho da marca, em uma cor só, herda `currentColor`). */
const IconeWhatsApp = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
  </svg>
);

export default function WhatsAppSupportBubble() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  if (pathname === "/dashboard/catalogo" || pathname.startsWith("/dashboard/catalogo/")) return null;

  // Início do celular (18/12/2026, pedido do dono): sem a bolha, que cobria os
  // cartões. No desktop o Início continua com ela.
  const escondeNoCelular = pathname === "/dashboard";

  return (
    <div
      ref={rootRef}
      className={`fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] right-4 z-40 md:bottom-5 md:right-5 ${escondeNoCelular ? "hidden md:block" : ""}`}
    >
      {open && (
        <section
          id="opcoes-suporte-velo"
          aria-label="Opções de suporte"
          className="absolute bottom-[68px] right-0 w-[min(280px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold">Como podemos ajudar?</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Escolha o canal de atendimento.</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar opções de suporte"
              className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="p-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/dashboard/configuracoes?tab=Suporte");
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <Ticket className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Abrir ticket na Velo</span>
                <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">Escreva sua dúvida e acompanhe a resposta no painel.</span>
              </span>
            </button>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#34B889]/10 text-[#21855F]">
                <IconeWhatsApp className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Falar no WhatsApp</span>
                <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">Abra uma conversa com o suporte da Velo.</span>
              </span>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </a>
          </div>
        </section>
      )}
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={open ? "Fechar opções de suporte" : "Abrir suporte da Velo"}
        aria-expanded={open}
        aria-controls="opcoes-suporte-velo"
        title="Suporte: ticket na Velo ou WhatsApp"
        className="grid size-14 place-items-center rounded-full bg-[#34B889] text-white shadow-[0_8px_20px_rgba(52,184,137,0.35)] transition-colors hover:bg-[#2CA77B] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#A7E5CF]"
      >
        <IconeWhatsApp className="h-7 w-7" />
      </button>
    </div>
  );
}
