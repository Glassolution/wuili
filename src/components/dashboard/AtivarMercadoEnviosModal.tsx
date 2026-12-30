import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, Ticket, Truck, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import IconeWhatsApp from "@/components/IconeWhatsApp";
import { useIsMobile } from "@/hooks/use-mobile";
import { linkDoWhatsApp, ROTA_ABRIR_TICKET } from "@/lib/contatoSuporte";
import {
  AJUDA_MERCADO_ENVIOS,
  MOTIVO_MERCADO_ENVIOS,
  PASSOS_MERCADO_ENVIOS,
  URL_ATIVAR_MERCADO_ENVIOS,
} from "../../../supabase/functions/_shared/mercadoEnvios";

type Props = { open: boolean; onClose: () => void };

const TITULO = "Ative o Mercado Envios";
const WHATSAPP = linkDoWhatsApp("Olá! Meu anúncio ficou com entrega a combinar e não consegui ativar o Mercado Envios.");
const abrirMercadoLivre = () => window.open(URL_ATIVAR_MERCADO_ENVIOS, "_blank", "noopener,noreferrer");

/** Celular: folha que sobe de baixo, com o botão principal sempre à vista. */
const Folha = ({ onClose, onTicket }: { onClose: () => void; onTicket: () => void }) => (
  <motion.div
    role="dialog"
    aria-modal="true"
    aria-label={TITULO}
    initial={{ y: "100%" }}
    animate={{ y: 0 }}
    exit={{ y: "100%" }}
    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[22px] bg-white"
  >
    <div className="flex items-start gap-3 px-5 pt-5">
      <h2 className="flex-1 text-[20px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#111111]">{TITULO}</h2>
      <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-1.5 -mt-1.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#F4F4F5] text-[#111111]">
        <X size={18} />
      </button>
    </div>

    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-2">
      <p className="text-[15px] leading-[1.5] text-[#3F3F46]">
        O anúncio está no ar, mas a entrega ficou como “a combinar”. {MOTIVO_MERCADO_ENVIOS}
      </p>
      <ol className="mt-4 divide-y divide-[#F1F1F3] border-y border-[#F1F1F3]">
        {PASSOS_MERCADO_ENVIOS.map((passo, i) => (
          <li key={passo} className="flex gap-3 py-3 text-[15px] leading-[1.45] text-[#18181B]">
            <span className="w-4 shrink-0 font-semibold tabular-nums">{i + 1}</span>
            <span>{passo}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[14px] leading-[1.45] text-[#52525B]">{AJUDA_MERCADO_ENVIOS}</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#E4E4E7] text-[14px] font-medium text-[#18181B]">
          <IconeWhatsApp className="size-[18px] text-[#16A34A]" /> WhatsApp
        </a>
        <button type="button" onClick={onTicket} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#E4E4E7] text-[14px] font-medium text-[#18181B]">
          <Ticket size={18} /> Abrir ticket
        </button>
      </div>
    </div>

    <div className="border-t border-[#F1F1F3] px-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] pt-3">
      <button type="button" onClick={abrirMercadoLivre} className="btn-primary btn-primary--md w-full">
        Abrir o Mercado Livre <ExternalLink size={14} />
      </button>
    </div>
  </motion.div>
);

/** Computador: janela central com os passos à esquerda e a ajuda à direita. */
const Janela = ({ onClose, onTicket }: { onClose: () => void; onTicket: () => void }) => (
  <motion.div
    role="dialog"
    aria-modal="true"
    aria-label={TITULO}
    initial={{ opacity: 0, y: 16 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: 10 }}
    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    className="relative grid w-full max-w-[760px] grid-cols-[minmax(0,1fr)_240px] overflow-hidden rounded-[20px] bg-white shadow-[0_32px_90px_-30px_rgba(10,15,31,0.45)]"
  >
    <div className="p-8">
      <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#111111]">{TITULO}</h2>
      <p className="mt-2 text-[14px] leading-[1.55] text-[#52525B]">
        O anúncio está no ar, mas a entrega ficou como “a combinar”. {MOTIVO_MERCADO_ENVIOS}
      </p>
      <ol className="mt-5 space-y-3">
        {PASSOS_MERCADO_ENVIOS.map((passo, i) => (
          <li key={passo} className="flex gap-3 text-[14px] leading-[1.5] text-[#18181B]">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#F4F4F5] text-[12px] font-semibold tabular-nums">{i + 1}</span>
            <span className="pt-px">{passo}</span>
          </li>
        ))}
      </ol>
      <button type="button" onClick={abrirMercadoLivre} className="btn-primary btn-primary--md mt-6">
        Abrir o Mercado Livre <ExternalLink size={14} />
      </button>
    </div>

    <aside className="flex flex-col border-l border-[#F1F1F3] bg-[#FAFAFA] p-6 pt-8">
      <Truck size={22} className="text-[#18181B]" aria-hidden="true" />
      <p className="mt-3 text-[14px] leading-[1.5] text-[#3F3F46]">{AJUDA_MERCADO_ENVIOS}</p>
      <div className="mt-4 space-y-2">
        <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center gap-2 rounded-[10px] border border-[#E4E4E7] bg-white px-3 text-[13.5px] font-medium text-[#18181B] transition-colors hover:bg-[#F4F4F5]">
          <IconeWhatsApp className="size-4 text-[#16A34A]" /> Chamar no WhatsApp
        </a>
        <button type="button" onClick={onTicket} className="flex h-10 w-full items-center gap-2 rounded-[10px] border border-[#E4E4E7] bg-white px-3 text-[13.5px] font-medium text-[#18181B] transition-colors hover:bg-[#F4F4F5]">
          <Ticket size={16} /> Abrir ticket
        </button>
      </div>
    </aside>

    <button type="button" onClick={onClose} aria-label="Fechar" className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-[#52525B] transition-colors hover:bg-[#EDEDEF]">
      <X size={16} />
    </button>
  </motion.div>
);

/**
 * Anúncio publicado, mas o Mercado Livre deixou a entrega "a combinar". Aparece logo
 * depois de publicar e pelo aviso em Publicações/Notificações. O texto vem de
 * `_shared/mercadoEnvios.ts`, o mesmo do e-mail, do Tilo e do suporte.
 */
const AtivarMercadoEnviosModal = ({ open, onClose }: Props) => {
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const abrirTicket = () => {
    onClose();
    navigate(ROTA_ABRIR_TICKET);
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center md:p-6">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0 bg-[#0A0F1F]/45" onClick={onClose} />
          {isMobile ? <Folha onClose={onClose} onTicket={abrirTicket} /> : <Janela onClose={onClose} onTicket={abrirTicket} />}
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

export default AtivarMercadoEnviosModal;
