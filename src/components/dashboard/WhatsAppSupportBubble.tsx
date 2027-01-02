import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Ticket, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import IconeWhatsApp from "@/components/IconeWhatsApp";
import { linkDoWhatsApp, ROTA_ABRIR_TICKET } from "@/lib/contatoSuporte";

/** `chatAberto`: o painel do Tilo está aberto no computador. */
export default function WhatsAppSupportBubble({ chatAberto = false }: { chatAberto?: boolean }) {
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

  // No chat com o Tilo a bolha sai (02/01/2027, pedido do dono).
  if (chatAberto || pathname === "/dashboard/atlas" || pathname.startsWith("/dashboard/atlas/")) return null;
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
                navigate(ROTA_ABRIR_TICKET);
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
              href={linkDoWhatsApp()}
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
