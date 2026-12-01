/*
  WhatsApp da etapa final do /vender ("Tirar dúvidas no WhatsApp", pedido do dono
  em 01/12/2026). Preencha `numero` só com dígitos, com DDI e DDD (ex.: 5511999998888).
  Enquanto estiver vazio, o botão não aparece (tirado a pedido do dono em 01/12/2026,
  até ele passar o número).
*/
export const WHATSAPP_DO_FUNIL = {
  numero: "",
  mensagem: "Oi! Vim pela página da Velo e queria tirar uma dúvida antes de assinar.",
};

export const linkDoWhatsApp = (): string | null => {
  const numero = WHATSAPP_DO_FUNIL.numero.replace(/\D/g, "");
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(WHATSAPP_DO_FUNIL.mensagem)}`;
};
