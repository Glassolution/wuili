/**
 * FAQ do Tilo resolvido em código.
 *
 * A maior parte das perguntas de navegação é sempre a mesma ("onde conecto o
 * Mercado Livre?", "como cancelo minha assinatura?"). Responder isso com um
 * modelo é gastar token para reescrever um texto que nunca muda. Aqui a
 * resposta sai pronta, em custo zero, e o modelo só entra quando a pergunta
 * realmente exige raciocínio ou geração de conteúdo.
 *
 * Regra de segurança do casamento: só responde quando a mensagem é curta e
 * bate com um padrão específico. Na dúvida, devolve null e deixa o modelo
 * cuidar. Errar para o lado do modelo custa alguns centavos; errar para o lado
 * do texto fixo custa a confiança do usuário.
 */
import { CANCEL_PAGE_HOW } from "./refundPolicy.ts";

export type AtlasFaqNavigation = {
  type: "navigation";
  label: string;
  route: string;
  variant?: "primary";
};

export type AtlasFaqEntry = {
  id: string;
  /** Precisa casar para a resposta fixa ser usada. */
  pattern: RegExp;
  /** Se presente, pelo menos um destes também precisa aparecer. */
  requires?: RegExp;
  message: string;
  actions?: AtlasFaqNavigation[];
};

const nav = (label: string, route: string, variant?: "primary"): AtlasFaqNavigation => ({
  type: "navigation",
  label,
  route,
  ...(variant ? { variant } : {}),
});

export const ATLAS_FAQ: AtlasFaqEntry[] = [
  {
    id: "conectar_ml",
    pattern: /\b(conectar|conecto|conexao|vincular|integrar|ligar)\b/,
    requires: /\b(mercado livre|mercadolivre|ml|marketplace)\b/,
    message:
      "Abra Integrações e toque em Conectar Mercado Livre. Entre na sua conta no site oficial e autorize a Velo. Você volta para cá com a conexão pronta.",
    actions: [nav("Abrir Integrações", "/dashboard/integracoes", "primary")],
  },
  {
    id: "onde_catalogo",
    pattern: /\b(onde|como)\b.*\b(catalogo|produtos?)\b|\b(achar|encontrar|buscar|escolher)\b.*\bprodutos?\b/,
    message: "Abra o Catálogo no menu lateral. Lá você escolhe um produto com estoque e vê o preço sugerido.",
    actions: [nav("Abrir Catálogo", "/dashboard/catalogo", "primary")],
  },
  {
    id: "onde_pedidos",
    pattern: /\b(onde|como)\b.*\b(pedidos?|vendas?|minhas vendas)\b/,
    message:
      "Suas vendas ficam em Pedidos. Se alguma não apareceu, confira em Integrações se a conta conectada é a mesma que vendeu.",
    actions: [nav("Abrir Pedidos", "/dashboard/pedidos", "primary")],
  },
  {
    id: "onde_publicacoes",
    pattern: /\b(onde|como)\b.*\b(publicacoes|publicacao|anuncios?|meus anuncios)\b/,
    message: "Seus anúncios ficam em Publicações. Ali você vê o status e abre cada um no Mercado Livre.",
    actions: [nav("Abrir Publicações", "/dashboard/publicacoes", "primary")],
  },
  {
    id: "planos_precos",
    pattern: /\b(plano|planos|preco|precos|quanto custa|valor da assinatura|assinar)\b/,
    message: "Abra Planos no painel para ver os valores de hoje e o que cada plano libera.",
    actions: [nav("Ver Planos", "/dashboard/planos", "primary")],
  },
  {
    id: "cancelar_assinatura",
    pattern: /\b(cancelar|cancelamento|encerrar)\b/,
    requires: /\b(assinatura|plano|conta)\b/,
    message:
      `${CANCEL_PAGE_HOW} Seu acesso continua até o fim do período pago; para reembolso, fale com o chat de suporte.`,
  },
  {
    id: "reembolso",
    pattern: /\b(reembolso|estorno|devolver o dinheiro|quero meu dinheiro)\b/,
    message:
      "Você pode pedir reembolso em até 7 dias após a contratação. Peça no chat de suporte para receber o link do atendimento. A análise leva até 5 a 7 dias úteis e o valor volta pelo mesmo meio de pagamento.",
  },
  {
    id: "pagina_de_vendas",
    pattern: /\b(pagina de venda|pagina de vendas|landing page|criar pagina|gerar pagina)\b/,
    message: "Em Páginas com IA, você escolhe o produto e o visual. A Velo monta a página para você editar.",
    actions: [nav("Criar página com IA", "/dashboard/paginas-com-ia/gerar", "primary")],
  },
  {
    id: "temas_loja",
    pattern: /\b(tema|temas|template|templates|modelo de loja|modelos de loja)\b/,
    message: "Os visuais ficam em Templates. Escolha um e personalize no editor, sem mexer em código.",
    actions: [nav("Ver Templates", "/dashboard/modelos", "primary")],
  },
  {
    id: "afiliados",
    pattern: /\b(afiliado|afiliados|indicacao|indicar|comissao|comissoes)\b/,
    message: "Em Comissões, você pega seu link de indicação e acompanha os resultados. O pedido de saque também fica ali.",
    actions: [nav("Abrir Comissões", "/dashboard/comissoes", "primary")],
  },
  {
    id: "entrega_a_combinar",
    pattern: /\b(entrega a combinar|a combinar)\b|\b(ativ\w+|ligar|ligo|sem|colocar|marcar)\b.*\bmercado envios\b/,
    message:
      "Sem o Mercado Envios a etiqueta não sai, e a fornecedora não consegue enviar o pedido. No Mercado Livre, abra Minha conta › Preferências de venda › Formas de entrega e ative o Mercado Envios. Depois volte ao anúncio e marque Mercado Envios na parte de entrega.",
    actions: [nav("Abrir Publicações", "/dashboard/publicacoes", "primary"), nav("Abrir um ticket", "/dashboard/configuracoes?tab=Suporte")],
  },
  {
    id: "anuncio_pausado",
    pattern: /\b(pausado|pausou|pausada|despausar)\b/,
    requires: /\b(anuncio|anuncios|publicacao|produto)\b/,
    message:
      "Abra Publicações para ver o motivo do seu anúncio. Se foi falta de estoque, ele volta quando o fornecedor repor.",
    actions: [nav("Abrir Publicações", "/dashboard/publicacoes")],
  },
];

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** Mensagem longa quase nunca é pergunta de FAQ: é pedido de conteúdo. */
const MAX_FAQ_CHARS = 160;

export const resolveAtlasFaq = (message: string) => {
  const raw = message.trim();
  if (!raw || raw.length > MAX_FAQ_CHARS) return null;

  const normalized = normalize(raw);
  // Pedido de geração de conteúdo nunca é FAQ, mesmo curto.
  if (/\b(escreva|escrever|gere|gerar|crie|criar titulo|titulo|descricao|texto|copy|otimiz)\b/.test(normalized)) {
    return null;
  }

  for (const entry of ATLAS_FAQ) {
    if (!entry.pattern.test(normalized)) continue;
    if (entry.requires && !entry.requires.test(normalized)) continue;
    return entry;
  }
  return null;
};
