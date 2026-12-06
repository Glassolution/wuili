import { WhatsappLogo } from "@phosphor-icons/react";

const SUPPORT_URL = `https://wa.me/551152970385?text=${encodeURIComponent("Olá! Preciso de ajuda com minha conta na Velo.")}`;

export default function WhatsAppSupportBubble() {
  return (
    <a
      href={SUPPORT_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Falar com o suporte no WhatsApp"
      title="Falar com o suporte no WhatsApp"
      className="fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 motion-reduce:transform-none md:right-6"
      style={{ backgroundColor: "#128C4A", bottom: "calc(96px + env(safe-area-inset-bottom, 0px))" }}
    >
      <WhatsappLogo size={32} weight="regular" aria-hidden="true" />
    </a>
  );
}