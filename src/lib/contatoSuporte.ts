/** Contatos de suporte da Velo usados no painel (balão de ajuda e avisos). */
export const linkDoWhatsApp = (mensagem = "Olá! Preciso de ajuda com minha conta na Velo.") =>
  `https://wa.me/551152970385?text=${encodeURIComponent(mensagem)}`;

export const ROTA_ABRIR_TICKET = "/dashboard/configuracoes?tab=Suporte";
