/*
  Suporte pelo Tilo (29/11/2026, pedido do dono). O balão flutuante do suporte
  saiu do painel; o suporte agora chega por dois caminhos:

  1. Pelo Tilo: quem pede para falar com o suporte recebe na hora (sem chamar a
     IA) um cartão "Abrir atendimento"; quem conta um problema recebe a resposta
     normal do Tilo e, junto, o mesmo cartão, caso queira passar para o time.
  2. Pelas Configurações › Suporte (`SupportTab`), que já existia.

  O cartão só abre o atendimento com o clique da pessoa (nada é aberto sozinho).
  Reembolso e cancelamento não viram "problema": essas conversas seguem as
  regras da Central de Ajuda (ver velo/06 Decisões/Reembolso só pela Central de
  Ajuda.md); se a pessoa pedir o suporte com essas palavras, o atendimento abre
  e a IA do suporte responde com as orientações fixas.
*/
import type { TicketCategory } from "@/lib/support";

export const ROTA_DO_SUPORTE = "/dashboard/configuracoes?tab=Suporte";

const sem = (texto: string) =>
  texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

// Pedido direto: "quero falar com o suporte", "abre um chamado", "falar com um humano".
// "Suporte" sozinho não basta: a Velo vende "suporte de celular", "suporte para TV"…
const PEDIDO_DE_SUPORTE = [
  /^\s*(o )?suporte\s*[.?!]*\s*$/,
  /\b(o|do|ao|no|pelo|com o|com) suporte\b(?! (de|para|pra) )/,
  /\bsuporte (humano|tecnico|da velo)\b/,
  /\bde suporte\s*([.?!,]|$)/,
  /\batendente\b/,
  /\batendimento (humano|com (uma )?pessoa)\b/,
  /\bfalar com (um |uma |o |a |alguem|algum)?\s*(humano|pessoa|atendente|alguem|time|equipe)\b/,
  /\babr(e|ir|a)\s+(um |o )?(chamado|ticket|atendimento|protocolo)\b/,
];

// Relato de problema: o Tilo responde e oferece o atendimento junto.
const RELATO_DE_PROBLEMA = [
  /\bproblema(s)?\b/,
  /\b(deu|da|aparece|apareceu|mostra) (um |uma )?erro\b/,
  /\berro\b/,
  /\bbug(ado|ou)?\b/,
  /\bnao (esta |ta |tá )?(funciona|funcionando|carrega|carregando|abre|abrindo|salva|salvando|aparece|aparecendo)\b/,
  /\b(travou|travando|trava|bugou|quebrou|caiu)\b/,
  /\bcobra(do|da|nca|ram) (duas vezes|em dobro|errad[oa]|indevid[oa])\b/,
  /\bnao recebi\b/,
];

// Assuntos com regra própria (Central de Ajuda): não viram "problema".
const ASSUNTO_DA_CENTRAL = /\b(reembolso|estorno|estornar|devolver (o |meu )?dinheiro|cancelar (a |minha )?assinatura|cancelamento)\b/;

export type IntencaoDeSuporte = "pedido" | "problema" | null;

export const intencaoDeSuporte = (texto: string): IntencaoDeSuporte => {
  const t = sem(texto);
  if (!t.trim()) return null;
  // Falando de produto ("vender o suporte articulado"), só vale o pedido claro de atendimento.
  const falaDeProduto = /\b(vender|vendo|anunciar|anuncio|publicar|comprar|produto)\b/.test(t);
  const pedidos = falaDeProduto ? PEDIDO_DE_SUPORTE.slice(4) : PEDIDO_DE_SUPORTE;
  if (pedidos.some((r) => r.test(t))) return "pedido";
  if (ASSUNTO_DA_CENTRAL.test(t)) return null;
  if (RELATO_DE_PROBLEMA.some((r) => r.test(t))) return "problema";
  return null;
};

export const categoriaDoRelato = (texto: string): TicketCategory => {
  const t = sem(texto);
  if (/\b(reembolso|estorno|devolver)\b/.test(t)) return "reembolso";
  if (/\b(cobranca|cobrado|cobrada|pagamento|pix|cartao|boleto|fatura|plano|assinatura)\b/.test(t)) return "financeiro";
  if (/\b(mercado livre|ml|anuncio|publicar|publicacao|integracao|conectar|shopee|fornecedor|c7)\b/.test(t)) return "integracao";
  if (/\b(conta|senha|login|entrar|e-?mail|acesso)\b/.test(t)) return "conta";
  if (/\b(erro|bug|trava|travou|nao funciona|quebrou|carrega)\b/.test(t)) return "bug";
  return "outros";
};

export const assuntoDoRelato = (texto: string) => {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > 70 ? `${limpo.slice(0, 67).trimEnd()}…` : limpo || "Atendimento aberto pelo Tilo";
};

export const RESPOSTA_PEDIDO_DE_SUPORTE =
  "Claro! Eu abro um atendimento com o time da Velo para você. É só confirmar abaixo: a sua mensagem vai junto, e a resposta chega em Configurações › Suporte (você também é avisado em Notificações).\n\nSe quiser, conte com mais detalhes o que aconteceu antes de abrir.";

/** Ação do cartão: guarda a mensagem que vai como primeira do atendimento. */
export type AtlasOpenSupportAction = {
  type: "open_support";
  label: string;
  /** Texto da pessoa que abre o atendimento. */
  message: string;
};

export const acaoDeAbrirSuporte = (mensagem: string): AtlasOpenSupportAction => ({
  type: "open_support",
  label: "Abrir atendimento com o suporte",
  message: mensagem.slice(0, 4000),
});

// O cartão lembra qual atendimento abriu (por mensagem do Tilo), para não abrir
// outro se a pessoa recarregar a conversa.
const chaveDoCartao = (mensagemId: string) => `velo:tilo-suporte:${mensagemId}`;

export const atendimentoAbertoPeloCartao = (mensagemId: string): string | null => {
  try {
    return window.localStorage.getItem(chaveDoCartao(mensagemId));
  } catch {
    return null;
  }
};

export const lembrarAtendimentoDoCartao = (mensagemId: string, ticketId: string) => {
  try {
    window.localStorage.setItem(chaveDoCartao(mensagemId), ticketId);
  } catch {
    // Sem armazenamento local o cartão só não lembra depois de recarregar.
  }
};
