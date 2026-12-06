import { ChatBubbleOvalLeftIcon, PhoneIcon } from "@heroicons/react/24/solid";
import { useLocation } from "react-router-dom";

const SUPPORT_URL = `https://wa.me/551152970385?text=${encodeURIComponent("Olá! Preciso de ajuda com minha conta na Velo.")}`;

export default function WhatsAppSupportBubble() {
  const { pathname } = useLocation();
  if (pathname === "/dashboard/catalogo" || pathname.startsWith("/dashboard/catalogo/")) return null;

  return (
    <a
      href={SUPPORT_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Falar com o suporte no WhatsApp"
      title="Falar com o suporte no WhatsApp"
      className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] right-4 z-40 grid size-14 place-items-center rounded-full bg-[#34B889] text-white shadow-[0_6px_18px_rgba(52,184,137,0.22)] transition-colors hover:bg-[#2CA77B] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#A7E5CF] md:bottom-5 md:right-5"
    >
      <span className="relative block size-8" aria-hidden="true">
        <ChatBubbleOvalLeftIcon className="size-8" />
        <PhoneIcon className="absolute left-[9px] top-[7px] size-[14px] text-[#34B889]" />
      </span>
    </a>
  );
}