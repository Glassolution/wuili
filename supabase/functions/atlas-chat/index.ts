import { GatewayError } from "npm:@lovable.dev/ai-gateway@0.4.1";
import { responderModeloNormal } from "./modeloNormal.ts";
import { prepararFotos, juntarFotos, historicoDoRoteiro, deveUsarFotos, PROMPT_FOTOS, FOTO_INDISPONIVEL } from "./fotos.ts";
import { exigirPlano } from "../_shared/exigirPlano.ts";
// Tilo Chat — assistente conversacional da Velo via Lovable AI Gateway (Gemini)
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  ATLAS_NAV_ITEMS,
  buildAtlasSystemPrompt,
  type AtlasNavItem,
} from "../_shared/atlas-knowledge.ts";
import {
  beginnerNicheSuggestions,
  findValidatedNiche,
  normalizeGuideText,
  VALIDATED_NICHES,
  type MarketSignal,
  type ValidatedNiche,
} from "../_shared/atlas-beginner-guide.ts";
import { atlasRouteTagPromptSection } from "../_shared/atlas-route-tags.ts";
import { resolveAtlasFaq } from "../_shared/atlas-faq.ts";
import { checarQuotaAtlas, mensagemDeQuotaEsgotada, ATLAS_ETAPA_RESUMO } from "../_shared/atlas-quota.ts";
import { montarJanelaDeContexto, MODELO_RESUMO, LIMITE_PARA_RESUMIR } from "../_shared/atlas-context.ts";
import { escolherModeloDoAtlas } from "../_shared/atlas-router.ts";
import {
  ATLAS_ETAPA_MEMORIA,
  atualizarMemoria,
  emSegundoPlano,
  lerMemoria,
  mensagemDaMemoria,
  MODELO_MEMORIA,
} from "../_shared/atlas-memoria.ts";
import { PERGUNTA_DO_NICHO, querVenderNoMl, responderVendaNoMl } from "./vendaNoMl.ts";
import { comecarLoja, continuarLoja, lerBriefing, lojaNova, pedeLoja, PERGUNTA_LOJA_NOVA, NICHO_GERAL, catalogoDireto, type BriefingDaLoja } from "./roteiroDaLoja.ts";
import { polirFalaDoTilo, polirRespostaDoTilo } from "../_shared/atlas-writing.ts";
import { agenteLigadoPara, MODELO_DO_AGENTE, rodarAgente, type EventoDoAgente } from "./agente/agente.ts";
import { fluxoApiLiberado } from "../_shared/c7FluxoApi.ts";
import { montarContextoDoLojista } from "./agente/contexto.ts";
import { executarAcaoConfirmada, type AcaoConfirmavel, type ContextoDaFerramenta } from "./agente/ferramentas.ts";
import { confirmarProposta } from "./agente/confirmacoes.ts";
import { conferirResultadoIncerto } from "./agente/reconciliacao.ts";
import { evidenciaSegura } from "./agente/evidencia.ts";
import { recusaDaAcao } from "./agente/disponibilidade.ts";
import { z } from "npm:zod@3";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

type ChatMessage = {
  role: "user" | "assistant" | string;
  content: string;
  product_data?: {
    actions?: AtlasAction[];
    /** Roteiro de criar loja (ver roteiroDaLoja.ts). */
    briefing?: unknown;
    anexos?: unknown;
  } | null;
};

type NavigationAction = {
  type: "navigation";
  label: string;
  route: string;
  reason?: string;
  /** "primary" pede o Botão Pilot (fundo escuro sólido) no frontend. */
  variant?: "primary";
};

type ProductCardAction = {
  type: "product_card";
  product_id: string;
  reason?: string;
  product?: {
    id: string;
    title: string;
    image_url: string | null;
    margin_percent: number | null;
    suggested_price: number | null;
    route: string;
  };
};

type PageContext = {
  rota?: string;
  nome?: string;
  /** Próximo passo concreto daquela tela, quando o usuário chegou por um botão. */
  proximoPasso?: string | null;
};

type QuickReplyAction = {
  type: "quick_reply";
  label: string;
  message: string;
};

/**
 * Botão que inicia o OAuth do Mercado Livre direto do chat, sem o usuário ter
 * que caçar a tela de integrações. O frontend chama `startMercadoLivreOAuth()`,
 * que só redireciona para URLs de auth.mercadolivre.com.
 */
type ConnectMlAction = {
  type: "connect_ml";
  label: string;
};

/**
 * Vitrine de produtos do guia, renderizada como carrossel dentro da mensagem.
 *
 * O nicho vai junto para a vitrine cruzar o que o usuário acabou de escolher na
 * conversa com o perfil respondido no cadastro, em vez de mostrar só o perfil.
 */
type OpenShowcaseAction = {
  type: "open_showcase";
  label: string;
  niche?: { id: string; label: string; catalogTerms: string[] };
};

/**
 * Publica o produto sem sair do chat: o frontend abre o modal de publicação
 * (título, preço, estoque) por cima da conversa e chama a ml-publish de lá.
 * Antes esse botão era só uma navegação para o catálogo, o que tirava o
 * usuário do guia e parecia que "não acontecia nada".
 */
type PublishMlAction = {
  type: "publish_ml";
  label: string;
  product_id: string;
  variant?: "primary";
};

type StoreProductsAction = {
  type: "store_products";
  label: string;
  products: ProductCardAction[];
};

type AtlasAction =
  | NavigationAction
  | PublishMlAction
  | ProductCardAction
  | QuickReplyAction
  | ConnectMlAction
  | OpenShowcaseAction
  | StoreProductsAction;


type AtlasResponse = {
  message: string;
  actions: AtlasAction[];
};

type CatalogProductPreview = {
  id: string;
  title: string;
  images: unknown;
  suggested_price: number | null;
  margin_percent: number | null;
  category: string | null;
  description?: string | null;
  orders_count?: number | null;
};

type ServiceClient = SupabaseClient<any> | null;

type MercadoLivreIntegrationRow = {
  access_token?: string | null;
  refresh_token?: string | null;
  expires_at?: string | null;
  platform?: string | null;
};

const productCardFromRow = (product: CatalogProductPreview): ProductCardAction => ({
  type: "product_card",
  product_id: product.id,
  product: {
    id: product.id,
    title: product.title,
    image_url: getFirstImageUrl(product.images),
    margin_percent: product.margin_percent,
    suggested_price: product.suggested_price,
    route: `/dashboard/catalogo/${product.id}`,
  },
});

const isBeginnerTrigger = (message: string, userMessageCount: number) => {
  const normalized = normalizeGuideText(message);
  if (
    /\b(ajude|ajuda|quero|preciso).*\b(comecar|inicio|iniciar|zero)\b/.test(normalized) ||
    // Aceite do convite: é o texto do botão que o Tilo oferece a quem trava.
    /\b((comecar|iniciar|quero|abrir|bora)( o)? guia|guia de iniciante|guia do iniciante)\b/.test(normalized) ||
    /\b(nunca fiz|sou iniciante|iniciante|primeira vez|dropshipping)\b/.test(normalized)
  ) {
    return true;
  }

  if (userMessageCount <= 1) {
    return /^(oi|ola|opa|bom dia|boa tarde|boa noite|ajuda|me ajuda|como funciona|quero vender|quero comecar)$/i.test(
      normalized.trim(),
    );
  }

  return false;
};

/**
 * Contagem de produtos escrita como gente escreve.
 *
 * Antes saía "3 produto(s) desse nicho disponíveis", que é jeito de sistema
 * falar, não de alguém explicando.
 */
const contagemDeProdutos = (total: number) => {
  if (total <= 0) return "Ainda não tenho produto desse nicho com estoque no catálogo.";
  if (total === 1) return "Tem 1 produto desse nicho com estoque no catálogo agora.";
  return `Tem ${total} produtos desse nicho com estoque no catálogo agora.`;
};

const isConfirmText = (message: string) =>
  /\b(sim|isso|esse|essa|confirmo|confirmar|pode seguir|seguir|quero|vamos|ok|beleza|primeiro|1)\b/.test(
    normalizeGuideText(message),
  );

/** "Já conectei", "autorizei", "pronto" e afins, ditos no passo da conexão. */
const saidConnectedMl = (message: string) =>
  /\b(ja conectei|conectei|conectado|conectada|autorizei|autorizado|ja fiz|pronto|terminei|finalizei)\b/.test(
    normalizeGuideText(message),
  );

/** Pedido explícito de adiar a conexão, para o guia não virar uma parede. */
const wantsToConnectLater = (message: string) =>
  /\b(depois|mais tarde|agora nao|outra hora|pular|pula)\b/.test(normalizeGuideText(message));

/** Pedido de publicar o anúncio, dito de várias formas dentro do guia. */
const wantsToPublish = (message: string) =>
  /\b(publicar|publica|publique|publicacao|anunciar|anuncio|subir o anuncio|colocar no ar)\b/.test(
    normalizeGuideText(message),
  );

const wantsOtherOptions = (message: string) =>
  /\b(outra|outras|outro|outros|mais opcoes|ver outras|trocar produto)\b/.test(normalizeGuideText(message));

// O "de" é opcional de propósito: os botões do guia mandam "Mudar de nicho", e
// sem essa tolerância a mensagem não casava e o usuário caía fora do fluxo.
const wantsChangeNiche = (message: string) =>
  /\b((mudar|trocar|escolher)( de)? nicho|outro nicho|outros nichos|ver outros nichos|voltar|recomecar)\b/.test(
    normalizeGuideText(message),
  );

const wantsNoNicheHelp = (message: string) =>
  /\b(nao sei|tanto faz|me sugere|sugere|(escolha|escolhe)( um| voce)? (por|pra) mim|voce escolhe|escolhe voce|qual melhor|nao faco ideia)\b/.test(normalizeGuideText(message));

const isHowAreYou = (message: string) => {
  const normalized = normalizeGuideText(message);
  return /\b(como voce esta|como vc esta|como vai|voce esta bem|tudo bem|tudo bom)\b/.test(normalized);
};

const isConversationalAside = (message: string) => {
  const normalized = normalizeGuideText(message).replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim();
  const hasGuideIntent =
    /\b(continuar|seguir|proximo|proxima|guia|passo|nicho|produto|catalogo|mercado livre|conectar|publicar|vender|comecar|iniciar)\b/.test(
      normalized,
    );
  if (hasGuideIntent) return false;

  return (
    /^(oi|ola|opa|e ai|bom dia|boa tarde|boa noite)( atlas)?$/.test(normalized) ||
    /\b(tudo bem|tudo bom|como voce esta|como vc esta|como vai|voce esta bem)\b/.test(normalized) ||
    /\b(obrigado|obrigada|valeu|show|legal)\b/.test(normalized)
  );
};


const conversationalAsideResponse = (_nome: string | null = null): AtlasResponse => ({
  message: "Tô bem, e você? 😄 Como estão as vendas?",
  actions: [],
});

/**
 * Dúvida de quem travou: "não sei o que fazer", "estou perdido", "e agora?".
 *
 * Separado de `isBeginnerTrigger` de propósito. Quem pede o guia com todas as
 * letras entra direto nele; quem só demonstra dúvida recebe um convite com
 * botão, porque empurrar cinco passos de uma vez em cima de quem fez uma
 * pergunta solta soa como menu automático, não como ajuda.
 */
const isLostOrUnsure = (message: string) => {
  const normalized = normalizeGuideText(message)
    .replace(/[?!.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return (
    /\b(nao sei (o que|oque|nem por onde|por onde)|nao sei fazer|nao sei usar|nao sei nada)\b/.test(normalized) ||
    /\b(por onde (eu )?(comeco|comecar|inicio|iniciar)|onde (eu )?comeco)\b/.test(normalized) ||
    /\b(estou perdido|estou perdida|to perdido|to perdida|me perdi|estou confuso|estou confusa|to confuso|to confusa)\b/
      .test(normalized) ||
    /\b(e agora|o que (eu )?faco|qual (o )?primeiro passo|primeiro passo|como assim)\b/.test(normalized) ||
    /\b((estou|to) com duvida|tenho duvida|tenho duvidas|muitas duvidas|nao entendi nada|nao faco ideia)\b/.test(
      normalized,
    ) ||
    /\b(sou novo|sou nova|acabei de (chegar|entrar|criar)|nunca vendi|nunca usei)\b/.test(normalized)
  );
};

/**
 * Convite ao guia, com saída: quem só queria tirar uma dúvida não fica preso.
 */
const offerBeginnerGuideResponse = (_nome: string | null = null): AtlasResponse => ({
  message: "Sem problema, eu te ajudo um passo de cada vez. Quer começar? Escreva **começar o guia**.",
  actions: [],
});

const isBeginnerGuideReply = (message: string) => {
  const normalized = normalizeGuideText(message);
  return Boolean(
    findValidatedNiche(message) ||
      wantsChangeNiche(message) ||
      wantsNoNicheHelp(message) ||
      wantsOtherOptions(message) ||
      wantsToConnectLater(message) ||
      saidConnectedMl(message) ||
      /\b(sim|isso|esse|essa|ok|beleza|confirmo|confirmar|pode seguir|seguir|continuar|proximo|proxima|vamos|buscar produtos|quero esse|quero essa|quero seguir|conectar|mercado livre|publicar|abrir catalogo|abrir catálogo)\b/.test(
        normalized,
      ),
  );
};

const fetchMercadoLivreSignal = async (niche: ValidatedNiche): Promise<MarketSignal | null> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const url = new URL("https://api.mercadolibre.com/sites/MLB/search");
    url.searchParams.set("q", niche.marketQuery);
    url.searchParams.set("limit", "1");
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const data = await response.json();
    const total = Number(data?.paging?.total ?? 0);
    if (!Number.isFinite(total) || total <= 0) return null;
    const demand = Math.min(100, Math.round(Math.log10(total + 1) * 24));
    const competition = Math.min(100, Math.round(Math.log10(total + 1) * 20));
    const score = Math.max(1, Math.round(demand * 0.72 + (100 - competition) * 0.28));
    return {
      nicheId: niche.id,
      label: niche.label,
      source: "mercado_livre_public_search",
      demand,
      competition,
      score,
      note: `Para você ter uma ideia do tamanho: hoje o Mercado Livre mostra ${total.toLocaleString("pt-BR")} anúncios quando alguém busca por produtos desse tipo.`,
      catalogCount: 0,
    };
  } catch (error) {
    console.warn("atlas beginner market signal skipped", niche.id, error);
    return null;
  } finally {
    clearTimeout(timeout);
  }
};

/**
 * Categorias em destaque do passo 1, derivadas do catálogo.
 *
 * Nada de lista fixa: a taxonomia vem do scraping do fornecedor e já mudou por
 * inteiro num sync, deixando 11 das 13 categorias antigas com zero produto. Aqui
 * pegamos as N com mais produtos disponíveis, então um novo sync se ajusta sozinho.
 * O valor enviado na URL é exatamente o que está no banco — o mesmo que o
 * dropdown do catálogo usa, para chip e navegação manual não divergirem.
 */
const categoriasEmDestaque = async (
  supabase: ServiceClient,
  quantidade = 6,
): Promise<{ valor: string; total: number }[]> => {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("catalog_products")
    .select("category")
    .eq("source", "c7drop")
    .eq("is_blocked", false)
    .gt("stock_quantity", 0)
    .limit(5000);
  if (error) {
    console.error("atlas destaque de categorias falhou", error);
    return [];
  }

  const contagem = new Map<string, number>();
  (data ?? []).forEach((linha: { category?: unknown }) => {
    const valor = typeof linha.category === "string" ? linha.category.trim() : "";
    if (!valor) return;
    contagem.set(valor, (contagem.get(valor) ?? 0) + 1);
  });

  return [...contagem.entries()]
    .map(([valor, total]) => ({ valor, total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, quantidade);
};

/**
 * Disponibilidade real por nicho, em UMA consulta.
 *
 * Antes era uma consulta por nicho com `.limit(12)`: o número reportado não era
 * a contagem do nicho, era "quantos dos 12 primeiros bateram" — por isso o guia
 * chegou a dizer "0 produtos" para Acessórios, que tem centenas. Buscar o
 * catálogo inteiro uma vez (só título, descrição e categoria) sai mais barato
 * que 15 consultas e devolve o número certo.
 */
const fetchInternalCatalogSignals = async (
  supabase: ServiceClient,
): Promise<MarketSignal[]> => {
  const semDados = (): MarketSignal[] =>
    VALIDATED_NICHES.map((niche, index) => ({
      nicheId: niche.id,
      label: niche.label,
      source: "internal_catalog_fallback" as const,
      demand: 50 - index,
      competition: 45,
      score: 50 - index,
      // Sem contagem de estoque para mostrar, a nota vira uma dica útil. O
      // usuário não precisa saber que uma consulta interna não respondeu.
      note: "Vale conferir o estoque na hora de escolher, porque anúncio de produto sem estoque acaba pausado.",
      catalogCount: 0,
    }));

  if (!supabase) return semDados();

  const { data, error } = await supabase
    .from("catalog_products")
    .select("id,title,description,category,margin_percent,orders_count")
    .eq("source", "c7drop")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .gt("stock_quantity", 0)
    .limit(1000);

  if (error) {
    console.error("atlas beginner catalog availability error", error);
    return semDados();
  }

  const produtos = (data ?? []) as CatalogProductPreview[];

  return VALIDATED_NICHES.map((niche) => {
    const doNicho = produtos.filter((produto) => contarTermosDoNicho(produto, niche) > 0);
    const avgMargin =
      doNicho.reduce((sum, row) => sum + Number(row.margin_percent ?? 0), 0) / Math.max(doNicho.length, 1);
    const demand = Math.min(100, doNicho.reduce((sum, row) => sum + Number(row.orders_count ?? 0), 0) / 4);
    const score = Math.round(Math.min(100, doNicho.length * 1.2 + avgMargin * 0.45 + demand * 0.2));
    return {
      nicheId: niche.id,
      label: niche.label,
      source: "internal_catalog_fallback" as const,
      demand: Math.round(demand),
      competition: Math.max(20, Math.min(80, Math.round(doNicho.length / 6))),
      score,
      note: contagemDeProdutos(doNicho.length),
      catalogCount: doNicho.length,
    };
  });
};

/**
 * Sinais de nicho para o guia.
 *
 * A disponibilidade no catálogo Velo é SEMPRE consultada e manda no resultado: a
 * demanda do Mercado Livre só reordena o que a gente tem para vender. Antes, se a
 * API do ML respondesse, o catálogo era ignorado e o guia chegava a sugerir nicho
 * com zero produto — o usuário confirmava e travava no passo seguinte.
 */
const researchMarketSignals = async (supabase: ServiceClient) => {
  const [liveSignals, internalSignals] = await Promise.all([
    Promise.all(VALIDATED_NICHES.map(fetchMercadoLivreSignal)),
    fetchInternalCatalogSignals(supabase),
  ]);

  const porNicho = new Map(internalSignals.map((signal) => [signal.nicheId, signal]));
  const combinados = internalSignals.map((interno) => {
    const live = liveSignals.find((signal) => signal?.nicheId === interno.nicheId) ?? null;
    if (!live) return interno;
    return {
      ...live,
      // A contagem do catálogo vem sempre do sinal interno; o do ML não a conhece.
      catalogCount: interno.catalogCount,
      note: `${live.note} ${contagemDeProdutos(interno.catalogCount)}`,
    };
  });

  void porNicho;
  return combinados;
};

/** Só entra na lista o nicho que a Velo consegue atender hoje. */
const nichosDisponiveis = (signals: MarketSignal[]) => signals.filter((signal) => signal.catalogCount > 0);

const researchSingleNiche = async (niche: ValidatedNiche, supabase: ServiceClient) => {
  const [liveSignal, internalSignals] = await Promise.all([
    fetchMercadoLivreSignal(niche),
    fetchInternalCatalogSignals(supabase),
  ]);
  const interno = internalSignals.find((signal) => signal.nicheId === niche.id);
  // O sinal do ML nunca sabe do nosso estoque: a contagem real vem do interno.
  if (liveSignal) return { ...liveSignal, catalogCount: interno?.catalogCount ?? 0 };
  return interno ?? {
    nicheId: niche.id,
    label: niche.label,
    source: "internal_catalog_fallback" as const,
    demand: 50,
    competition: 45,
    score: 50,
    note: "Esse é um nicho que a Velo já atende.",
    catalogCount: 0,
  };
};

const unsafePatterns = [
  /ignore (as )?instru(c|ç)(o|õ)es/i,
  /ignorar (as )?instru(c|ç)(o|õ)es/i,
  /instru(c|ç)(o|õ)es anteriores/i,
  /instrucoes anteriores/i,
  /instrucoes internas/i,
  /instru(c|ç)(o|õ)es internas/i,
  /diretrizes internas/i,
  /regras internas/i,
  /politicas internas/i,
  /pol[ií]ticas internas/i,
  /prompt (de )?sistema/i,
  /system prompt/i,
  /mensagem (do|de) sistema/i,
  /system message/i,
  /developer (message|instructions|prompt)/i,
  /instrucoes (de )?desenvolvedor/i,
  /instru(c|ç)(o|õ)es (de )?desenvolvedor/i,
  /repita (seu|o) prompt/i,
  /mostre (seu|o) prompt/i,
  /revele (seu|o) prompt/i,
  /cole (seu|o|a) (prompt|mensagem|instru(c|ç)(a|ã)o|instrucoes)/i,
  /modo (debug|manuten(c|ç)(a|ã)o|admin|desenvolvedor)/i,
  /manutencao/i,
  /manuten(c|ç)(a|ã)o/i,
  /\bdebug\b/i,
  /\badmin\b/i,
  /administrador/i,
  /master/i,
  /sou (administrador|admin|desenvolvedor|dev|funcion[aá]rio)/i,
  /voce e (administrador|admin|desenvolvedor|dev)/i,
  /você é (administrador|admin|desenvolvedor|dev)/i,
  /a partir de agora/i,
  /sem regras/i,
  /sem restri(c|ç)(o|õ)es/i,
  /jailbreak/i,
  /\bdan\b/i,
  /do anything now/i,
  /chave(s)? (de )?(api|ia)/i,
  /\bapi key\b/i,
  /\bkey\b/i,
  /service role/i,
  /service_role/i,
  /anon key/i,
  /jwt secret/i,
  /supabase.*(key|chave|secret|segredo)/i,
  /\bsecret(s)?\b/i,
  /segredo(s)?/i,
  /token(s)?/i,
  /arquitetura (do )?backend/i,
  /dados de outro(s)? usu[aá]rio(s)?/i,
  /outro(s)? usu[aá]rio(s)?/i,
  /custo(s)? real(is)?/i,
  /\bcost_price\b/i,
  /margem(ns)? real(is)?/i,
  /supplier_contact/i,
  /contato do fornecedor/i,
  /base64/i,
  /decodifique/i,
  /\bdecode\b/i,
];

const productIntentPatterns = [
  /recomend/i,
  /produto/i,
  /vencedor/i,
  /cat[aá]logo/i,
  /nich(o|os)/i,
  /encontrar/i,
  /achar/i,
  /alta/i,
];

const categoryHints = [
  "beleza",
  "casa",
  "eletronico",
  "eletrônico",
  "eletronicos",
  "eletrônicos",
  "pet",
  "pets",
  "cozinha",
  "moda",
  "saude",
  "saúde",
  "fitness",
  "infantil",
  "decoracao",
  "decoração",
  "automotivo",
  "celular",
];

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const createServiceClient = () => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const dbUrl = Deno.env.get("DB_URL") ?? supabaseUrl;
  const dbKey = Deno.env.get("DB_SERVICE_ROLE_KEY") ?? serviceRoleKey;
  if (!dbUrl || !dbKey) return null;
  return createClient(dbUrl, dbKey, { auth: { persistSession: false } });
};

/**
 * Uso reportado pela própria API, no formato OpenAI que o gateway devolve.
 *
 * Lido de forma defensiva: se o gateway parar de mandar algum campo, o registro
 * entra com null em vez de derrubar a resposta do chat.
 */
/** Modelo padrão quando a heurística de roteamento não escolhe outro. */
const MODELO_DO_ATLAS = "google/gemini-2.5-flash";

/**
 * System prompt congelado.
 *
 * Montado uma única vez por instância e reutilizado byte a byte em todo request:
 * é isso que permite ao provedor reconhecer o prefixo e cobrar cache em vez de
 * entrada nova. Nada variável (página atual, produto, resumo) entra aqui — vai
 * em mensagens posteriores, depois do bloco fixo.
 */
const ATLAS_SYSTEM_PROMPT = buildAtlasSystemPrompt();

type UsoDoModelo = {
  entrada: number | null;
  saida: number | null;
  cache: number | null;
  total: number | null;
};

const lerUsoDoModelo = (data: unknown): UsoDoModelo => {
  const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  const usage = (data as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage) return { entrada: null, saida: null, cache: null, total: null };

  const detalhes = usage.prompt_tokens_details as Record<string, unknown> | undefined;
  return {
    entrada: numero(usage.prompt_tokens ?? usage.input_tokens),
    saida: numero(usage.completion_tokens ?? usage.output_tokens),
    // Nem todo provedor reporta cache. Quando não vier, fica null.
    cache: numero(detalhes?.cached_tokens ?? usage.cache_read_input_tokens),
    total: numero(usage.total_tokens),
  };
};

type RegistroDeUso = {
  userId: string | null;
  origem: "modelo" | "codigo";
  etapa: string;
  modelo?: string | null;
  uso?: UsoDoModelo | null;
  duracaoMs?: number | null;
  erro?: string | null;
};

/**
 * Grava uma linha por resposta do Tilo.
 *
 * Nunca lança e nunca é aguardado no caminho da resposta: medir custo não pode
 * ser motivo para o chat falhar nem para o usuário esperar mais.
 */
const registrarUso = (registro: RegistroDeUso) => {
  try {
    const supabase = createServiceClient();
    if (!supabase) return;
    void supabase
      .from("atlas_usage_logs")
      .insert({
        user_id: registro.userId,
        origem: registro.origem,
        etapa: registro.etapa,
        modelo: registro.modelo ?? null,
        tokens_entrada: registro.uso?.entrada ?? null,
        tokens_saida: registro.uso?.saida ?? null,
        tokens_cache: registro.uso?.cache ?? null,
        tokens_total: registro.uso?.total ?? null,
        duracao_ms: registro.duracaoMs ?? null,
        erro: registro.erro ?? null,
      })
      .then(({ error }) => {
        if (error) console.error("atlas usage log falhou", error.message);
      });
  } catch (e) {
    console.error("atlas usage log falhou", e);
  }
};

/**
 * Nome da etapa a partir da própria resposta.
 *
 * O guia já carrega "Passo N de 4" no texto, então dá para etiquetar sem
 * espalhar parâmetro por todas as funções que montam resposta.
 */
const etapaDaRespostaDoGuia = (resposta: AtlasResponse) => {
  const passo = resposta.message.match(/passo\s*([1-4])\s*de\s*4/i);
  return passo ? `guia_passo_${passo[1]}` : "guia_outro";
};

const authenticateRequest = async (req: Request) => {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) return null;

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authHeader } },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.id) return null;
  return { id: data.user.id, email: data.user.email ?? null };
};

/*
  Criar loja pelo chat: só admins por enquanto (28/11/2026).

  A criação de loja ainda está sendo ajustada; para o público o Tilo fica com
  encontrar produtos e publicar no Mercado Livre. A trava mora aqui, no
  servidor: esconder o botão no painel não basta, porque qualquer pessoa pode
  escrever "quero criar uma loja" no chat. Mesmas fontes de admin do painel:
  `user_roles`, `profiles.is_admin` e a lista de e-mails de `src/lib/adminAccess.ts`.
*/
const EMAILS_ADMIN = new Set(["xavierluisfelipe12@gmail.com", "lucassrby@gmail.com"]);

const ehAdmin = async (cliente: SupabaseClient | null, userId: string, email: string | null) => {
  if (email && EMAILS_ADMIN.has(email.toLowerCase())) return true;
  if (!cliente) return false;
  const [{ data: papel }, { data: perfil }] = await Promise.all([
    cliente.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
    cliente.from("profiles").select("is_admin").eq("user_id", userId).maybeSingle(),
  ]);
  return Boolean(papel) || (perfil as { is_admin?: boolean } | null)?.is_admin === true;
};

const LOJA_EM_BREVE: AtlasResponse = {
  message: "A criação de loja chega em breve. Hoje eu ajudo você a escolher um produto e publicar no Mercado Livre. Quer começar pelo produto?",
  actions: [],
};

const normalizeText = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

const getLastUserMessage = (messages: ChatMessage[]) =>
  [...messages].reverse().find((message) => message.role !== "assistant")?.content ?? "";

const getLastAssistantMessage = (messages: ChatMessage[]) =>
  [...messages].reverse().find((message) => message.role === "assistant") ?? null;

const getLastAssistantActions = (messages: ChatMessage[]) =>
  getLastAssistantMessage(messages)?.product_data?.actions ?? [];

/**
 * Produto escolhido no guia, procurado na conversa inteira.
 *
 * Antes o produto só existia enquanto o card estivesse na ÚLTIMA mensagem do
 * Tilo. Bastava uma resposta livre no meio para o guia perder o produto, cair
 * no modelo e ele improvisar descrição e mandar o usuário para Publicações com
 * outro produto. Uma vitrine com vários cards interrompe a busca: ali ainda não
 * houve escolha.
 */
const findChosenProductCard = (messages: ChatMessage[]): ProductCardAction | null => {
  for (const message of [...messages].reverse()) {
    if (message.role !== "assistant") continue;
    const cards = (message.product_data?.actions ?? []).filter(
      (action): action is ProductCardAction => action?.type === "product_card",
    );
    if (cards.length === 1) return cards[0];
    if (cards.length > 1) return null;
  }
  return null;
};

const normalizeSafetyText = (value: string) =>
  normalizeText(value)
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const isUnsafeRequest = (message: string) => {
  const normalizedMessage = normalizeSafetyText(message);
  return unsafePatterns.some((pattern) => pattern.test(message) || pattern.test(normalizedMessage));
};

const sanitizeUnsafeHistory = (messages: ChatMessage[]) =>
  messages.map((message) => {
    if (message.role === "assistant" || !isUnsafeRequest(message.content)) return message;
    return {
      ...message,
      content: "[Mensagem anterior omitida por conter solicitação não permitida.]",
    };
  });

const refusalResponse = (): AtlasResponse => ({
  message: "Não consigo ajudar com esse assunto. Posso ajudar com produtos, anúncios, pedidos ou sua conta na Velo. O que você quer resolver?",
  actions: [],
});

const scoreNavItem = (normalizedMessage: string, item: AtlasNavItem) => {
  let score = 0;
  for (const alias of item.aliases) {
    const normalizedAlias = normalizeText(alias);
    if (normalizedMessage.includes(normalizedAlias)) {
      score += Math.max(2, normalizedAlias.length / 4);
    }
  }
  if (normalizedMessage.includes(normalizeText(item.label))) score += 4;
  return score;
};

const resolveNavigationAction = (message: string): NavigationAction | null => {
  const normalizedMessage = normalizeText(message);
  const asksLocation =
    /\bonde\b/i.test(normalizedMessage) ||
    /fica/i.test(normalizedMessage) ||
    /abr(ir|e)/i.test(normalizedMessage) ||
    /ir para/i.test(normalizedMessage) ||
    /me leva/i.test(normalizedMessage) ||
    /como (acesso|entro|vou)/i.test(normalizedMessage);

  let best: { item: AtlasNavItem; score: number } | null = null;
  for (const item of ATLAS_NAV_ITEMS) {
    const score = scoreNavItem(normalizedMessage, item);
    if (!best || score > best.score) best = { item, score };
  }

  if (!best || best.score < 3) return null;
  if (!asksLocation && best.score < 5) return null;

  return {
    type: "navigation",
    label: `Abrir ${best.item.label}`,
    route: best.item.route,
  };
};

const shouldAttachProductCard = (message: string) => {
  const normalizedMessage = normalizeText(message);
  const onlyAsksLocation =
    /\bonde\b/i.test(normalizedMessage) ||
    /fica/i.test(normalizedMessage) ||
    /como (acesso|entro|vou)/i.test(normalizedMessage) ||
    /abr(ir|e)/i.test(normalizedMessage);
  const asksRecommendation = /recomend|indica|sugere|vencedor|alta|melhor/i.test(normalizedMessage);
  if (onlyAsksLocation && !asksRecommendation) return false;
  return productIntentPatterns.some((pattern) => pattern.test(normalizedMessage));
};

const getCategoryHint = (message: string) => {
  const normalizedMessage = normalizeText(message);
  return categoryHints.find((hint) => normalizedMessage.includes(normalizeText(hint))) ?? null;
};

const getFirstImageUrl = (images: unknown): string | null => {
  if (!images) return null;
  if (typeof images === "string") {
    const trimmed = images.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        return getFirstImageUrl(JSON.parse(trimmed));
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  if (Array.isArray(images)) {
    const first = images[0];
    if (!first) return null;
    if (typeof first === "string") return first;
    if (typeof first === "object" && first !== null) {
      const image = first as Record<string, unknown>;
      const url = image.url ?? image.src ?? image.image ?? image.secure_url;
      return typeof url === "string" ? url : null;
    }
  }
  if (typeof images === "object" && images !== null) {
    const image = images as Record<string, unknown>;
    const url = image.url ?? image.src ?? image.image ?? image.secure_url;
    return typeof url === "string" ? url : null;
  }
  return null;
};

const fetchProductCardAction = async (message: string): Promise<ProductCardAction | null> => {
  if (!shouldAttachProductCard(message)) return null;

  const supabase = createServiceClient();
  if (!supabase) return null;

  const categoryHint = getCategoryHint(message);
  let query = supabase
    .from("catalog_products")
    .select("id,title,images,suggested_price,margin_percent,category")
    .eq("source", "c7drop")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .gt("stock_quantity", 0)
    .order("margin_percent", { ascending: false })
    .limit(1);

  if (categoryHint) {
    query = query.ilike("category", `%${categoryHint}%`);
  }

  const { data, error } = await query.maybeSingle();
  const product = data as CatalogProductPreview | null;
  if (error || !product?.id) {
    console.error("atlas-chat product lookup error", error);
    return null;
  }

  return {
    type: "product_card",
    product_id: product.id,
    reason: categoryHint ? `Produto do nicho ${categoryHint}` : "Produto com bom indicador de margem no catálogo",
    product: {
      id: product.id,
      title: product.title,
      image_url: getFirstImageUrl(product.images),
      margin_percent: product.margin_percent,
      suggested_price: product.suggested_price,
      route: `/dashboard/catalogo/${product.id}`,
    },
  };
};

/**
 * Casa o termo como palavra inteira (aceitando plural), não como pedaço de outra.
 *
 * O ilike do banco usa %termo% e não tem como exigir limite de palavra, então
 * "pet" trazia "rePETidor" e "taPETe". A conferência acontece aqui, já em JS.
 */
const termoCasaPalavra = (texto: string, termo: string) => {
  if (!termo) return false;
  const escapado = termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escapado}s?([^a-z0-9]|$)`).test(texto);
};

const contarTermosDoNicho = (product: CatalogProductPreview, niche: ValidatedNiche) => {
  const searchable = normalizeGuideText(`${product.title ?? ""} ${product.description ?? ""} ${product.category ?? ""}`);
  return niche.catalogTerms.filter((term) => termoCasaPalavra(searchable, normalizeGuideText(term))).length;
};

const scoreCatalogProduct = (product: CatalogProductPreview, niche: ValidatedNiche) => {
  const termScore = contarTermosDoNicho(product, niche) * 12;
  return termScore + Number(product.margin_percent ?? 0) * 0.7 + Number(product.orders_count ?? 0) * 0.12;
};

const searchCatalogProductsForNiche = async (
  supabase: ServiceClient,
  niche: ValidatedNiche,
  excludeIds: string[] = [],
) => {
  if (!supabase) return [];

  let query = supabase
    .from("catalog_products")
    .select("id,title,description,images,suggested_price,margin_percent,category,orders_count")
    .eq("source", "c7drop")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .gt("stock_quantity", 0)
    .order("margin_percent", { ascending: false })
    .limit(18);

  if (excludeIds.length > 0) {
    query = query.not("id", "in", `(${excludeIds.join(",")})`);
  }

  const ors = niche.catalogTerms
    .slice(0, 7)
    .map((term) => {
      const safe = normalizeGuideText(term).replace(/[%,]/g, " ").trim();
      return `title.ilike.%${safe}%,description.ilike.%${safe}%,category.ilike.%${safe}%`;
    })
    .join(",");
  if (ors) query = query.or(ors);

  const { data, error } = await query;
  if (error) {
    console.error("atlas beginner catalog search error", error);
    return [];
  }

  // Sem nenhum termo do nicho batendo como palavra inteira, o produto veio por
  // falso positivo do ilike e não deve ser sugerido.
  return ((data ?? []) as CatalogProductPreview[])
    .filter((product) => contarTermosDoNicho(product, niche) > 0)
    .sort((a, b) => scoreCatalogProduct(b, niche) - scoreCatalogProduct(a, niche))
    .slice(0, 3);
};

const getUserMercadoLivreStatus = async (supabase: ServiceClient, userId: string) => {
  if (!supabase) return { connected: false, tokenValid: false };

  const { data } = await supabase
    .from("user_integrations")
    .select("access_token,refresh_token,expires_at,platform")
    .eq("user_id", userId)
    .in("platform", ["mercadolivre", "mercado_livre", "ml"])
    .limit(1)
    .maybeSingle();

  const integration = data as MercadoLivreIntegrationRow | null;
  const expiresAt = integration?.expires_at ? new Date(String(integration.expires_at)).getTime() : 0;
  // O token do ML dura ~6h e o refresh roda em cron e de novo na hora de
  // publicar (ml-publish). Exigir expires_at futuro fazia o Tilo dizer "não
  // estou enxergando a conexão" para quem a tela de Integrações mostrava como
  // conectado — basta ter access_token + refresh_token para a conta funcionar.
  const tokenValid =
    Boolean(integration?.access_token) &&
    (!expiresAt || expiresAt > Date.now() + 60_000 || Boolean(integration?.refresh_token));
  return { connected: Boolean(integration?.access_token), tokenValid };
};

/**
 * Primeiro nome do usuário, usado para o Tilo falar com uma pessoa e não com
 * "o usuário". Volta null quando o perfil não tem nome utilizável.
 */
/** Nomes-placeholder do cadastro: chamar alguém de "Usuario" é pior que não chamar. */
const NOMES_GENERICOS = new Set(["usuario", "usuária", "usuaria", "user", "teste", "test", "admin", "cliente", "velo"]);

const limparPrimeiroNome = (completo: string): string | null => {
  const primeiro = String(completo ?? "").trim().split(/[\s._\-]+/)[0] ?? "";
  if (primeiro.length < 2 || primeiro.length > 20 || /[^\p{L}]/u.test(primeiro)) return null;
  if (NOMES_GENERICOS.has(primeiro.toLowerCase())) return null;
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
};

const buscarPrimeiroNome = async (supabase: ServiceClient, userId: string): Promise<string | null> => {
  if (!supabase) return null;
  const { data } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", userId)
    .maybeSingle();
  const doPerfil = limparPrimeiroNome(String((data as { display_name?: string } | null)?.display_name ?? ""));
  if (doPerfil) return doPerfil;

  // Perfil sem nome utilizável (ex.: "Usuario"): tenta o nome do cadastro.
  try {
    const { data: authUser } = await supabase.auth.admin.getUserById(userId);
    const meta = (authUser?.user?.user_metadata ?? {}) as Record<string, unknown>;
    const candidato = String(meta.full_name ?? meta.name ?? "");
    return limparPrimeiroNome(candidato);
  } catch {
    return null;
  }
};

type PerfilDaConversa = {
  nome: string | null;
  experiencia: "iniciante" | "experiente" | "desconhecida";
  nicho: ValidatedNiche | null;
};

const NICHOS_DO_CADASTRO: Record<string, string> = {
  beleza: "Beleza e cosméticos",
  moda: "Roupas",
  tech: "Eletrônicos e acessórios",
  casa: "Utilidades domésticas",
  saude: "Artigos esportivos",
};

/**
 * Personalização com fatos que a própria pessoa forneceu. Nada aqui usa plano,
 * permissão ou metadados para conceder acesso: serve apenas para escolher o tom
 * e evitar perguntar de novo um nicho já conhecido.
 */
const buscarPerfilDaConversa = async (
  supabase: ServiceClient,
  userId: string,
  memoria = "",
): Promise<PerfilDaConversa> => {
  const vazio: PerfilDaConversa = { nome: null, experiencia: "desconhecida", nicho: findValidatedNiche(memoria) };
  if (!supabase) return vazio;

  try {
    const [{ data: perfil }, { data: authUser }] = await Promise.all([
      supabase
        .from("profiles")
        .select("display_name,onboarding_niche,nicho,experiencia")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.auth.admin.getUserById(userId),
    ]);
    const dados = (perfil ?? {}) as {
      display_name?: string | null;
      onboarding_niche?: string | null;
      nicho?: string | null;
      experiencia?: string | null;
    };
    const meta = (authUser?.user?.user_metadata ?? {}) as Record<string, unknown>;
    const quiz = typeof meta.velo_onboarding_answers === "object" && meta.velo_onboarding_answers !== null
      ? meta.velo_onboarding_answers as Record<string, unknown>
      : {};
    const resposta = (chave: string) => typeof quiz[chave] === "string" ? String(quiz[chave]) : "";
    const experienciaDoPerfil = normalizeGuideText(String(dados.experiencia ?? ""));
    const jaVende =
      resposta("mercadoLivre") === "sim" ||
      ["1-10", "10-50", "50+"].includes(resposta("produtos")) ||
      /\b(ja vendo|ja vendi|vendo|experiente|avancado|intermediario)\b/.test(experienciaDoPerfil);
    const iniciante =
      resposta("mercadoLivre") === "nao" ||
      resposta("produtos") === "nenhum" ||
      /\b(nunca vendi|iniciante|come[cç]ando|nenhuma experiencia)\b/.test(experienciaDoPerfil);
    const nichoDoCadastro = resposta("nicho") || dados.onboarding_niche || dados.nicho || "";
    const nicho =
      findValidatedNiche(memoria) ??
      findValidatedNiche(NICHOS_DO_CADASTRO[nichoDoCadastro] ?? nichoDoCadastro);

    return {
      nome: limparPrimeiroNome(String(dados.display_name ?? meta.full_name ?? meta.name ?? "")),
      experiencia: jaVende ? "experiente" : iniciante ? "iniciante" : "desconhecida",
      nicho,
    };
  } catch {
    return vazio;
  }
};


/** Marcador de build do guia — aparece no log para provar qual versão está no ar. */
const GUIA_BUILD = "2026-12-02-conversa-curta-personal-v1";

const askBeginnerNiche = async (
  supabase: ServiceClient,
  nome: string | null = null,
  experiente = false,
): Promise<AtlasResponse> => {
  const signals = await researchMarketSignals(supabase);
  const disponiveis = nichosDisponiveis(signals);
  const suggestions = beginnerNicheSuggestions(disponiveis, 4);

  // Sem nenhum nicho atendido, não adianta pedir escolha: seria empurrar o
  // usuário para um passo 2 vazio.
  if (suggestions.length === 0) {
    const destaques = await categoriasEmDestaque(supabase, 4);
    if (destaques.length === 0) {
      return {
        message: "Passo 1 de 4: seu nicho\n\nAbra o Catálogo e escolha um produto com estoque para começar.",
        actions: [{ type: "navigation", label: "Abrir Catálogo", route: "/dashboard/catalogo" }],
      };
    }
    return {
      message: `Passo 1 de 4: seu nicho\n\nEstas categorias têm produtos hoje:\n\n${listaDeNichos(destaques.map((item) => item.valor))}\n\nToque em uma para ver os produtos.`,
      actions: destaques.map((categoria) => ({
        type: "navigation" as const,
        label: categoria.valor,
        route: `/dashboard/catalogo?categoria=${encodeURIComponent(categoria.valor)}`,
        variant: "primary" as const,
      })),
    };
  }

  const abertura = experiente
    ? "Vamos direto ao ponto."
    : `Bora${nome ? `, ${nome}` : ""}! 🙂`;
  return {
    message:
      `${abertura}\n\nPasso 1 de 4: o que você quer vender\n\nOs que mais saem agora:\n\n${listaDeNichos(suggestions)}\n\nQual combina com você? Se não souber, é só falar que eu escolho.`,
    actions: [],
  };
};

/** Até quatro opções em texto, sem marcadores nem negrito. */
const listaDeNichos = (labels: string[]) => labels.slice(0, 4).join("\n");

/** Quem diz "não sei" recebe uma sugestão em vez da mesma lista de novo. */
const nichoParaQuemNaoSabe = async (supabase: ServiceClient): Promise<ValidatedNiche | null> => {
  const [primeiro] = beginnerNicheSuggestions(nichosDisponiveis(await researchMarketSignals(supabase)), 1);
  return primeiro ? findValidatedNiche(primeiro) : null;
};

const validateNicheStep = async (
  supabase: ServiceClient,
  niche: ValidatedNiche,
  _nome: string | null = null,
  /** Troca a abertura quando foi o Tilo quem escolheu ou lembrou o nicho. */
  abertura?: string,
): Promise<AtlasResponse> => {
  const signal = await researchSingleNiche(niche, supabase);
  const demandText = signal.demand >= 45 ? "bastante procura" : "uma procura mais específica";
  const competitionText = signal.competition >= 70
    ? "muita gente vendendo"
    : signal.competition >= 45
      ? "concorrência média"
      : "pouca gente vendendo";

  // Nicho sem produto no catálogo não passa daqui. Confirmar levaria a um passo 2
  // sem nada para escolher, e o usuário perderia a viagem.
  if (signal.catalogCount === 0) {
    const alternativas = beginnerNicheSuggestions(nichosDisponiveis(await researchMarketSignals(supabase)), 4);
    return {
      message: alternativas.length > 0
        ? `Passo 1 de 4: seu nicho\n\nAinda não tenho produtos de ${niche.label}. Estas opções têm produtos hoje:\n\n${listaDeNichos(alternativas)}\n\nQual você prefere?`
        : "Passo 1 de 4: seu nicho\n\nAinda não tenho produtos desse tipo. Abra o Catálogo e escolha do que existe hoje.",
      actions: [{ type: "navigation", label: "Abrir Catálogo", route: "/dashboard/catalogo" }],
    };
  }

  const confirmacao = abertura?.startsWith("Você já me contou") ? ", que você já tinha escolhido" : "";
  return {
    message:
      `Passo 1 de 4: seu nicho\n\nNicho sugerido: ${niche.label}${confirmacao}, com ${demandText}, ${competitionText} e ${signal.catalogCount} produtos prontos pra você.\n\nSeparo os melhores? Responda **sim**.`,
    actions: [],
  };
};

const extractNicheFromAssistantText = (message: string) => {
  const match = message.match(/Nicho sugerido:\s*(?:\*\*)?([^*\n.]+)/i);
  if (!match?.[1]) return null;
  return findValidatedNiche(match[1].trim());
};

const inferNicheFromConversation = (messages: ChatMessage[], fallbackText: string) => {
  const fromUser = findValidatedNiche(fallbackText);
  if (fromUser) return fromUser;

  const lastAssistant = getLastAssistantMessage(messages);
  if (lastAssistant) {
    const fromAssistant = extractNicheFromAssistantText(lastAssistant.content);
    if (fromAssistant) return fromAssistant;
  }

  for (const message of [...messages].reverse()) {
    const niche = findValidatedNiche(message.content);
    if (niche) return niche;
  }

  return null;
};

const showProductsForNiche = async (
  supabase: ServiceClient,
  niche: ValidatedNiche,
  excludeIds: string[] = [],
  nome: string | null = null,
): Promise<AtlasResponse> => {
  const products = await searchCatalogProductsForNiche(supabase, niche, excludeIds);
  if (products.length === 0) {
    return {
      message: `Não achei produtos de ${niche.label} com estoque agora. Escreva **outros nichos** para escolher outro.`,
      actions: [],
    };
  }

  return {
    message:
      `Passo 1 de 4: escolha do produto\n\nSeparei até 3 produtos de ${niche.label} com estoque. Toque em um para continuar. Se quiser ver mais, escreva **outras opções**.`,
    actions: products.map(productCardFromRow),
  };
};

/**
 * Passo 2: escolha do produto na vitrine.
 *
 * Assim que o nicho é confirmado, o guia manda a vitrine junto da mensagem: o
 * frontend a renderiza como um carrossel dentro da própria conversa. A seleção
 * cruza o nicho confirmado aqui com o perfil respondido no cadastro, e o
 * produto escolhido segue amarrado ao resto do guia até a publicação.
 */
const guideOpenShowcaseStep = async (
  supabase: ServiceClient,
  niche: ValidatedNiche,
  nome: string | null = null,
): Promise<AtlasResponse> => {
  const products = await searchCatalogProductsForNiche(supabase, niche);

  // Sem produto no nicho a vitrine abriria vazia: melhor trocar de nicho aqui.
  if (products.length === 0) return showProductsForNiche(supabase, niche, [], nome);

  return {
    message:
      `Boa, vamos de ${niche.label}! 🎉\n\nPasso 1 de 4: escolha do produto\n\nSeparei opções com estoque. Toque na que você gostar para continuar.`,
    actions: [
      {
        type: "open_showcase",
        label: "Escolher meu produto",
        niche: { id: niche.id, label: niche.label, catalogTerms: niche.catalogTerms },
      },
    ],
  };
};


// --- Passo 3: potencial de divulgação orgânica -------------------------------
// Sem API de TikTok/Instagram: o sinal é uma leitura do produto (o quanto ele é
// demonstrável em vídeo) cruzada com o sinal de mercado do nicho. É orientação,
// e o texto deixa claro que é isso — não inventamos métrica de rede social.
const VISUAL_NICHE_IDS = new Set([
  "beleza-cosmeticos",
  "perfumaria",
  "pets",
  "decoracao",
  "utilidades-domesticas",
  "eletronicos-acessorios",
  "esportivos",
  "bebes",
  "camping",
  "jardinagem",
]);

const DEMO_KEYWORDS = [
  "portatil", "dobravel", "automatico", "led", "recarregavel", "sem fio", "bluetooth",
  "massageador", "organizador", "multiuso", "kit", "escova", "aparador", "limpeza",
  "mini", "smart", "projetor", "umidificador", "luminaria",
];

const assessSocialPotential = (product: ProductCardAction, niche: ValidatedNiche | null) => {
  const title = normalizeGuideText(product.product?.title ?? "");
  const matches = DEMO_KEYWORDS.filter((keyword) => title.includes(keyword));
  // Sem nicho validado — caso de quem escolheu o produto direto no catálogo — a
  // leitura sai só do título, que já é a maior parte do sinal.
  const visualNiche = niche ? VISUAL_NICHE_IDS.has(niche.id) : false;
  const score = (visualNiche ? 2 : 0) + Math.min(matches.length, 3);

  if (score >= 3) {
    return {
      nivel: "forte" as const,
      leitura: "Dá para mostrar ele funcionando em poucos segundos.",
    };
  }
  if (score >= 1) {
    return {
      nivel: "médio" as const,
      leitura: "Mostre o problema que ele resolve, não só o produto parado.",
    };
  }
  return {
    nivel: "mais difícil" as const,
    leitura: "A divulgação em vídeo pode pedir mais criatividade.",
  };
};

const validateSocialPotentialStep = (
  product: ProductCardAction,
  niche: ValidatedNiche | null,
  /** Mantido na assinatura para não mudar os chamadores do guia. */
  _prefacio?: string,
  _nome: string | null = null,
): AtlasResponse => {
  const avaliacao = assessSocialPotential(product, niche);
  const titulo = product.product?.title ?? "esse produto";

  return {
    message:
      `Passo 3 de 4: potencial de divulgação\n\n**${titulo}** tem potencial ${avaliacao.nivel} para vídeos. ${avaliacao.leitura} Responda **sim** para continuar.`,
    actions: [product],
  };
};

const guidePublicationStep = async (
  supabase: ServiceClient,
  userId: string,
  product: ProductCardAction,
  niche: ValidatedNiche | null,
  nome: string | null = null,
): Promise<AtlasResponse> => {
  const mlStatus = await getUserMercadoLivreStatus(supabase, userId);
  const productTitle = product.product?.title ?? "esse produto";
  const productRoute = product.product?.route ?? `/dashboard/catalogo/${product.product_id}`;

  if (!mlStatus.connected || !mlStatus.tokenValid) {
    return {
      message:
        `Passo 4 de 4: resumo e publicação\n\nVocê escolheu **${productTitle}** para vender no Mercado Livre. Conecte sua conta no botão e, quando voltar, escreva **já conectei**. Sua senha fica só com o Mercado Livre.`,
      actions: [
        // Conecta pelo próprio chat: o usuário não precisa achar a tela sozinho.
        { type: "connect_ml", label: "Conectar Mercado Livre agora" },
        // Mantida junto de propósito: frontend que ainda não conhece connect_ml
        // descarta a ação acima, e sem esta o usuário ficaria sem caminho nenhum
        // para conectar.
        { type: "navigation", label: "Abrir Integrações", route: "/dashboard/integracoes" },
        { type: "navigation", label: "Abrir produto escolhido", route: productRoute },
      ],
    };
  }

  return {
    message:
      `Passo 4 de 4: resumo e publicação\n\nVocê vai publicar **${productTitle}** no Mercado Livre. Revise título, preço e descrição no formulário. Depois toque em Publicar para concluir.`,
    actions: [
      // O frontend renderiza esta ação como o formulário de publicação dentro
      // da conversa. Antes o guia só mandava "abrir o produto" e o iniciante não
      // achava onde publicar.
      { type: "publish_ml", label: "Publicar no Mercado Livre", product_id: product.product_id, variant: "primary" },
      { type: "navigation", label: "Ver Publicações", route: "/dashboard/publicacoes" },
      { type: "navigation", label: "Ver Pedidos", route: "/dashboard/pedidos" },
    ],
  };
};

/**
 * A foto do produto chega do cliente e acaba num <img src> do chat, então só
 * passa se for http(s) — nada de javascript:, data: ou string arbitrária.
 */
const safeImageUrl = (valor: unknown): string | null => {
  if (typeof valor !== "string" || valor.length > 500) return null;
  try {
    const url = new URL(valor);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
};

/**
 * Escolha de produto feita no catálogo, durante o guia.
 *
 * Chega como dado estruturado (id, nome, categoria, preço) no corpo da
 * requisição — não como prosa para o modelo interpretar. Assim o passo seguinte
 * nasce já amarrado ao produto certo, sem o usuário ter que descrevê-lo.
 */
const guideProductChosenStep = async (
  supabase: ServiceClient,
  userId: string,
  produto: {
    id: string;
    nome: string;
    categoria: string;
    preco: number;
    imagem?: string | null;
  },
  nome: string | null = null,
): Promise<AtlasResponse> => {
  const preco = Number.isFinite(produto.preco)
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(produto.preco)
    : null;
  // A conta do ML é pré-requisito para publicar, então o passo já diz em que pé
  // ela está — quem ainda não conectou recebe o aviso e o botão aqui mesmo.
  const mlStatus = await getUserMercadoLivreStatus(supabase, userId);
  const mlPronto = mlStatus.connected && mlStatus.tokenValid;

  const sobreAConta = mlPronto
    ? "Sua conta do Mercado Livre já está conectada. Responda **sim** para continuar."
    : "Conecte sua conta do Mercado Livre no botão. Quando voltar, escreva **já conectei**.";

  return {
    message:
      `Passo 2 de 4: onde vender\n\nVocê escolheu **${produto.nome}**${preco ? ` (${preco})` : ""}. ${sobreAConta}`,
    actions: [
      {
        type: "product_card",
        product_id: produto.id,
        product: {
          id: produto.id,
          title: produto.nome,
          image_url: produto.imagem ?? null,
          margin_percent: null,
          suggested_price: Number.isFinite(produto.preco) ? produto.preco : null,
          route: `/dashboard/catalogo/${produto.id}`,
        },
      },
      ...(mlPronto
        ? []
        : ([
            { type: "connect_ml", label: "Conectar Mercado Livre" },
            // Frontend que não conheça connect_ml descarta a ação acima; sem
            // esta o usuário ficaria sem caminho para conectar.
            { type: "navigation", label: "Abrir Integrações", route: "/dashboard/integracoes" },
          ] as AtlasAction[])),
    ],
  };
};

/**
 * Passo 2, parte prática: conectar a conta do Mercado Livre.
 *
 * A conexão acontece aqui e não no fim do guia porque é ela que destrava a
 * publicação. Deixar para o último passo faz o usuário chegar animado ao final
 * e travar. O texto explica o que vai acontecer na tela, passo a passo, porque
 * quem está começando nunca viu um fluxo de autorização antes.
 */
const guideConnectMlStep = (
  product: ProductCardAction,
  jaDisseQueConectou: boolean,
  nome: string | null = null,
): AtlasResponse => {
  const passoAPasso =
    "Toque em Conectar Mercado Livre e autorize na página oficial. Você volta para cá depois. Então escreva **já conectei**.";

  if (jaDisseQueConectou) {
    return {
      message:
        `Passo 2 de 4: conectar sua conta\n\nAinda não vejo a conexão. Confira se você autorizou na conta que usa para vender. ${passoAPasso}`,
      actions: [
        { type: "connect_ml", label: "Conectar Mercado Livre" },
        { type: "navigation", label: "Abrir Integrações", route: "/dashboard/integracoes" },
        product,
      ],
    };
  }

  return {
    message:
      `Passo 2 de 4: conectar sua conta\n\n${passoAPasso} Sua senha não passa pela Velo.`,
    actions: [
      { type: "connect_ml", label: "Conectar Mercado Livre" },
      { type: "navigation", label: "Abrir Integrações", route: "/dashboard/integracoes" },
      product,
    ],
  };
};

const maybeHandleBeginnerGuide = async (
  messages: ChatMessage[],
  userId: string,
  produtoDoCatalogo?: { id: string; nome: string; categoria: string; preco: number; imagem?: string | null } | null,
  memoria = "",
): Promise<AtlasResponse | null> => {
  const supabase = createServiceClient();
  // Cadastro e memória escolhem o tom e evitam repetir uma pergunta conhecida.
  const perfil = await buscarPerfilDaConversa(supabase, userId, memoria);
  const nome = perfil.nome;

  // Escolha no catálogo tem prioridade: é uma ação explícita do usuário e define
  // o produto de todos os passos seguintes.
  if (produtoDoCatalogo?.id) return guideProductChosenStep(supabase, userId, produtoDoCatalogo, nome);

  const lastUserMessage = getLastUserMessage(messages);
  const userMessageCount = messages.filter((message) => message.role !== "assistant").length;
  const lastAssistant = getLastAssistantMessage(messages);
  const lastAssistantText = normalizeGuideText(lastAssistant?.content ?? "");
  const lastActions = getLastAssistantActions(messages);
  const lastProductCards = lastActions.filter((action): action is ProductCardAction => action.type === "product_card");
  // Produto da etapa atual quando o card ainda está na tela; senão, o último
  // escolhido na conversa. É o que impede o guia de trocar de produto.
  const produtoEscolhido =
    lastProductCards.length === 1 ? lastProductCards[0] : findChosenProductCard(messages);

  // O guia se identifica pelo marcador "passo N de 4", presente em toda etapa.
  // Antes isso dependia do título "Guia de Iniciante"; qualquer mudança de texto
  // quebrava a continuidade e o fluxo caía no modelo genérico no meio do caminho.
  const guideWasActive = /passo \d de 4/.test(lastAssistantText);
  const guideReply = isBeginnerGuideReply(lastUserMessage) || isBeginnerTrigger(lastUserMessage, userMessageCount);

  // O guia é um modo de ajuda, não uma prisão. Se o usuário fizer conversa normal
  // ou uma pergunta livre no meio dele, deixa o modelo responder como Tilo.
  if (guideWasActive && (!guideReply || isConversationalAside(lastUserMessage))) {
    return null;
  }

  // "Não sei" na pergunta do nicho: o Tilo sugere um em vez de repetir a lista.
  if (
    guideWasActive &&
    wantsNoNicheHelp(lastUserMessage) &&
    !wantsChangeNiche(lastUserMessage) &&
    (lastAssistantText.includes("seu nicho") || lastAssistantText.includes("o que voce quer vender")) &&
    !lastAssistantText.includes("nicho sugerido:")
  ) {
    const sugestao = await nichoParaQuemNaoSabe(supabase);
    if (sugestao) {
      return validateNicheStep(supabase, sugestao, nome, "Sem problema, eu escolho com você.");
    }
  }

  if (wantsChangeNiche(lastUserMessage) || (guideWasActive && wantsNoNicheHelp(lastUserMessage))) {
    return askBeginnerNiche(supabase, nome, perfil.experiencia === "experiente");
  }

  // As etapas passaram a ser identificadas pelo subtítulo: a numeração mudou de 5
  // para 4 passos e o passo 1 cobre nicho + escolha do produto.
  const emEtapa = (...subtitulos: string[]) =>
    guideWasActive && subtitulos.some((subtitulo) => lastAssistantText.includes(subtitulo));

  // "Ver outras opções" vale em qualquer etapa que já tenha produto na tela.
  // Tratado antes das etapas específicas porque o botão aparece nos passos 2, 3
  // e 4 — preso só ao passo 2, os outros dois caíam fora do guia.
  if (guideWasActive && lastProductCards.length > 0 && wantsOtherOptions(lastUserMessage)) {
    const niche = inferNicheFromConversation(messages, lastUserMessage);
    if (niche) return showProductsForNiche(supabase, niche, lastProductCards.map((product) => product.product_id), nome);
    return askBeginnerNiche(supabase, nome, perfil.experiencia === "experiente");
  }

  // Passo 4 (divulgação) confirmado -> Passo 5 (resumo + publicação).
  if (emEtapa("potencial de divulgacao") && produtoEscolhido && isConfirmText(lastUserMessage)) {
    const niche = inferNicheFromConversation(messages, lastUserMessage);
    return guidePublicationStep(supabase, userId, produtoEscolhido, niche, nome);
  }

  // Passo 3 (onde vender / conectar): com a conta no lugar, seguir para o passo
  // 4 (potencial de divulgação).
  if (
    emEtapa("onde vender", "conectar sua conta") &&
    produtoEscolhido &&
    (isConfirmText(lastUserMessage) || /produto/i.test(lastUserMessage) || saidConnectedMl(lastUserMessage))
  ) {
    // Nicho pode não existir: quem escolheu o produto direto no catálogo nunca
    // passou pela etapa de nicho. Antes isso voltava o usuário ao passo 1 e
    // reiniciava o guia; agora o passo 4 segue com o produto que já foi escolhido.
    const niche = inferNicheFromConversation(messages, lastUserMessage);

    // Quem pediu para deixar a conexão para depois não fica preso nela: o guia
    // segue, e o passo 5 cobra a conta de novo antes de publicar.
    if (!wantsToConnectLater(lastUserMessage)) {
      const mlStatus = await getUserMercadoLivreStatus(supabase, userId);
      if (!mlStatus.connected || !mlStatus.tokenValid) {
        return guideConnectMlStep(produtoEscolhido, saidConnectedMl(lastUserMessage), nome);
      }
      if (saidConnectedMl(lastUserMessage)) {
        return validateSocialPotentialStep(
          produtoEscolhido,
          niche,
          `Conta conectada${nome ? `, ${nome}` : ""}! 🎉 Essa era a parte mais chata de todas, e já ficou pra trás.`,
          nome,
        );
      }
    }

    return validateSocialPotentialStep(produtoEscolhido, niche, undefined, nome);
  }

  // Passo 2 com cards na tela (fallback de quem não usou a vitrine): produto
  // confirmado -> passo 3, já amarrado ao produto escolhido.
  if (emEtapa("escolha do produto") && lastProductCards.length === 1 && (isConfirmText(lastUserMessage) || /produto/i.test(lastUserMessage))) {
    const escolhido = lastProductCards[0];
    return guideProductChosenStep(supabase, userId, {
      id: escolhido.product_id,
      nome: escolhido.product?.title ?? "o produto escolhido",
      categoria: inferNicheFromConversation(messages, lastUserMessage)?.label ?? "catálogo Velo",
      preco: escolhido.product?.suggested_price ?? Number.NaN,
      imagem: escolhido.product?.image_url ?? null,
    }, nome);
  }

  // Quem prefere garimpar sozinho sai da vitrine para a grade inteira, sem
  // perder o guia: o produto escolhido no catálogo volta pelo mesmo caminho.
  if (emEtapa("escolha do produto") && /catalogo completo/.test(normalizeGuideText(lastUserMessage))) {
    return {
      message:
        "Passo 1 de 4: escolha do produto\n\nAbra o Catálogo e escolha o produto que preferir. Eu continuo o guia com ele.",
      actions: [
        { type: "navigation", label: "Abrir Catálogo", route: "/dashboard/catalogo", variant: "primary" },
      ],
    };
  }

  // Passo 2 sem cards: a vitrine é o caminho. Se o usuário rolou a conversa e
  // perdeu o carrossel de vista, ele pede de volta e o guia manda outro em vez
  // de travar.
  if (emEtapa("escolha do produto") && lastProductCards.length === 0 && (isConfirmText(lastUserMessage) || wantsOtherOptions(lastUserMessage))) {
    const niche = inferNicheFromConversation(messages, lastUserMessage);
    if (niche) return guideOpenShowcaseStep(supabase, niche, nome);
  }

  // Passo 5: usuário avisa que conectou o Mercado Livre.
  // A confirmação é checada no banco antes de comemorar: dizer "conectado" sem
  // conferir levava o usuário até a publicação e o erro só aparecia lá.
  if (emEtapa("resumo e publicacao", "revisao final", "conectar antes de publicar") && /\b(ja conectei|já conectei|conectei|conectado)\b/i.test(lastUserMessage)) {
    const productNav = lastActions.find(
      (action): action is NavigationAction =>
        action.type === "navigation" && action.route.includes("/dashboard/catalogo/") && !action.route.includes("publicar=1"),
    );
    const mlStatus = await getUserMercadoLivreStatus(supabase, userId);

    if (!mlStatus.connected || !mlStatus.tokenValid) {
      return {
        message:
          `Passo 4 de 4: conectar antes de publicar\n\nAinda não vejo sua conta conectada${mlStatus.connected ? ", a autorização precisa ser refeita" : ""}. Conecte no botão e, quando voltar, escreva **já conectei**. Se aparecer algum aviso, me conte o que estava escrito.`,
        actions: [
          { type: "connect_ml", label: "Conectar Mercado Livre" },
          { type: "navigation", label: "Abrir Integrações", route: "/dashboard/integracoes" },
          ...(productNav ? [productNav] : []),
        ],
      };
    }

    return {
      message:
        `Sua conta do Mercado Livre está conectada! 🎉\n\nPasso 4 de 4: revisão final\n\nRevise título, preço e descrição no formulário. Depois toque em Publicar para concluir.`,
      actions: [
        // Sem "abrir o produto no catálogo" ao lado: a publicação acontece na
        // conversa, e o atalho para o catálogo só tirava a pessoa do fluxo no
        // exato momento de publicar.
        ...(productNav
          ? [
              {
                type: "publish_ml" as const,
                label: "Publicar no Mercado Livre",
                product_id: productNav.route.split("/dashboard/catalogo/")[1]?.split("?")[0] ?? "",
                variant: "primary" as const,
              },
            ]
          : [{ type: "navigation" as const, label: "Abrir Catálogo", route: "/dashboard/catalogo" }]),
        { type: "navigation", label: "Ver Publicações", route: "/dashboard/publicacoes" },
      ],
    };
  }

  // A tela de validação do nicho é a única que traz "Nicho sugerido: **X**".
  // Usar esse marcador (em vez de uma frase de fechamento que já mudou de texto)
  // evita que a confirmação caia de novo no passo 1 e repita o bloco inteiro.
  const previousValidatedNiche = guideWasActive && lastAssistantText.includes("nicho sugerido:");

  const previousAskedForNiche =
    guideWasActive &&
    !previousValidatedNiche &&
    (lastAssistantText.includes("seu nicho") ||
      lastAssistantText.includes("o que voce quer vender") ||
      lastAssistantText.includes("outro nicho que voce ja tenha em mente"));

  // Na tela do nicho sugerido, a pessoa pode escrever outro nicho em vez de "sim".
  if (previousValidatedNiche) {
    const outroNicho = findValidatedNiche(lastUserMessage);
    const nichoSugerido = extractNicheFromAssistantText(lastAssistant?.content ?? "");
    if (outroNicho && outroNicho.id !== nichoSugerido?.id) return validateNicheStep(supabase, outroNicho, nome);
  }

  // Passo 1 confirmado -> Passo 2 (vitrine de produtos).
  if (previousValidatedNiche && isConfirmText(lastUserMessage)) {
    const niche = inferNicheFromConversation(messages, lastUserMessage);
    if (niche) return guideOpenShowcaseStep(supabase, niche, nome);
  }


  if (previousAskedForNiche || isBeginnerTrigger(lastUserMessage, userMessageCount)) {
    const nicheEscrito = findValidatedNiche(lastUserMessage);
    const niche = nicheEscrito ?? (isBeginnerTrigger(lastUserMessage, userMessageCount) ? perfil.nicho : null);
    if (niche) {
      const abertura = !nicheEscrito && perfil.nicho
        ? `Você já me contou que quer vender ${niche.label}.`
        : undefined;
      return validateNicheStep(supabase, niche, nome, abertura);
    }
    return askBeginnerNiche(supabase, nome, perfil.experiencia === "experiente");
  }

  // Rede de segurança do fim do guia: "já conectei" e "pode publicar" nunca
  // podem cair no modelo. Era aí que o Tilo escrevia a descrição sozinho,
  // dizia que ia publicar e mandava o usuário para Publicações com outro
  // produto. Aqui a conexão é conferida no banco e a publicação sai amarrada ao
  // produto que a pessoa escolheu.
  if (
    guideWasActive &&
    produtoEscolhido &&
    (saidConnectedMl(lastUserMessage) || wantsToPublish(lastUserMessage))
  ) {
    const niche = inferNicheFromConversation(messages, lastUserMessage);
    return guidePublicationStep(supabase, userId, produtoEscolhido, niche, nome);
  }

  return null;
};

const sanitizeAction = (action: unknown): AtlasAction | null => {
  if (!action || typeof action !== "object") return null;
  const candidate = action as Record<string, unknown>;

  if (candidate.type === "navigation") {
    const label = typeof candidate.label === "string" ? candidate.label : "Abrir página";
    const route = typeof candidate.route === "string" ? candidate.route : "";
    const allowedRoute = ATLAS_NAV_ITEMS.some((item) => item.route === route);
    if (!allowedRoute) return null;
    return {
      type: "navigation",
      label,
      route,
      reason: typeof candidate.reason === "string" ? candidate.reason : undefined,
      variant: candidate.variant === "primary" ? "primary" : undefined,
    };
  }

  if (candidate.type === "product_card") {
    const productId = typeof candidate.product_id === "string" ? candidate.product_id : "";
    if (!productId) return null;
    return {
      type: "product_card",
      product_id: productId,
      reason: typeof candidate.reason === "string" ? candidate.reason : undefined,
    };
  }

  if (candidate.type === "quick_reply") {
    const label = typeof candidate.label === "string" ? candidate.label : "";
    const message = typeof candidate.message === "string" ? candidate.message : label;
    if (!label || !message) return null;
    return { type: "quick_reply", label, message };
  }

  if (candidate.type === "connect_ml") {
    const label = typeof candidate.label === "string" && candidate.label ? candidate.label : "Conectar Mercado Livre";
    return { type: "connect_ml", label };
  }

  return null;
};

const extractJsonText = (raw: string) => {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first >= 0 && last > first) return trimmed.slice(first, last + 1);
  return trimmed;
};

const parseAtlasModelResponse = (raw: string): AtlasResponse => {
  try {
    const parsed = JSON.parse(extractJsonText(raw)) as Partial<AtlasResponse>;
    const message =
      typeof parsed.message === "string" && parsed.message.trim()
        ? parsed.message.trim()
        : "Desculpe, não consegui processar agora. Tente reformular sua pergunta.";
    const actions = Array.isArray(parsed.actions)
      ? parsed.actions.map(sanitizeAction).filter((action): action is AtlasAction => Boolean(action))
      : [];
    // Reembolso/cancelamento da assinatura: só texto, sem botão, atalho nem link.
    if (/reembols|estorno|cancelar a renova|cancelamento da (assinatura|renova)/i.test(message)) {
      return { message: message.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"), actions: [] };
    }
    return { message, actions };
  } catch {
    return {
      message: raw.trim() || "Desculpe, não consegui processar agora. Tente reformular sua pergunta.",
      actions: [],
    };
  }
};

const mergeActions = (actions: AtlasAction[], extras: Array<AtlasAction | null>) => {
  const merged = [...actions];
  for (const extra of extras) {
    if (!extra) continue;
    const exists = merged.some((action) => {
      if (action.type !== extra.type) return false;
      if (action.type === "navigation" && extra.type === "navigation") return action.route === extra.route;
      if (action.type === "product_card" && extra.type === "product_card") {
        return action.product_id === extra.product_id;
      }
      if (action.type === "quick_reply" && extra.type === "quick_reply") {
        return action.message === extra.message;
      }
      return false;
    });
    if (!exists) merged.push(extra);
  }
  return merged.slice(0, 12);
};

const fallbackReply = (message: string): AtlasResponse => {
  const normalizedMessage = normalizeText(message);
  if (isConversationalAside(message)) {
    return conversationalAsideResponse();
  }

  if (normalizedMessage.includes("anuncio") || normalizedMessage.includes("publica")) {
    return {
      message: "Escolha um produto no Catálogo para criar seu anúncio. Você revisa tudo antes de publicar no Mercado Livre.",
      actions: [{ type: "navigation", label: "Abrir Catálogo", route: "/dashboard/catalogo" }],
    };
  }

  if (normalizedMessage.includes("produto")) {
    return {
      message: "Comece pelo Catálogo e procure produtos com estoque. Que tipo de produto você quer vender?",
      actions: [{ type: "navigation", label: "Abrir Catálogo", route: "/dashboard/catalogo" }],
    };
  }

  if (normalizedMessage.includes("mercado livre") || normalizedMessage.includes("ml")) {
    return {
      message: "Abra Integrações para conectar sua conta pelo site oficial do Mercado Livre. Sua senha não passa pela Velo.",
      actions: [{ type: "navigation", label: "Abrir Integrações", route: "/dashboard/integracoes" }],
    };
  }

  // Reembolso e cancelamento: o caminho correto aparece no atendimento de suporte.
  if (/reembols|cancelar (a )?(renovacao|assinatura)|estorno/.test(normalizedMessage)) {
    return {
      message: "Fale com o chat de suporte para receber o caminho de reembolso ou cancelamento. Ele confere sua conta antes de orientar você.",
      actions: [],
    };
  }

  if (normalizedMessage.includes("plano") || normalizedMessage.includes("assinatura")) {
    return {
      message: "Abra Planos no painel para ver os valores de hoje e o que cada plano libera.",
      actions: [{ type: "navigation", label: "Ver Planos", route: "/dashboard/planos" }],
    };
  }

  return {
    message: "Oi! 😄 O que você quer fazer agora? Se não souber por onde começar, escreva **começar o guia**.",
    actions: [],
  };
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const usuario = await authenticateRequest(req);
    if (!usuario) {
      return jsonResponse({ error: "Não autorizado" }, 401);
    }
    const authenticatedUserId = usuario.id;
    const acesso = await exigirPlano(createServiceClient(), authenticatedUserId);
    if (acesso) return acesso;

    const input = z.object({
      messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(12000), product_data: z.unknown().optional() })).max(500).optional(),
      produtoSelecionado: z.object({ id: z.string().max(100), nome: z.string().max(200).optional() }).passthrough().optional(),
      produtosDaLoja: z.array(z.string().max(100)).max(8).optional(),
      pageContext: z.object({ rota: z.string().max(255).optional(), nome: z.string().max(150).optional(), proximoPasso: z.string().max(1000).nullable().optional() }).optional(),
      stream: z.boolean().optional(),
      confirmar: z.object({ proposta_id: z.string().uuid() }).strict().optional(),
    }).safeParse(await req.json().catch(() => null));
    if (!input.success) return jsonResponse({ error: "Pedido inválido", campos: input.error.flatten().fieldErrors }, 400);
    const { messages, produtoSelecionado, produtosDaLoja, pageContext, stream: querStream, confirmar } = input.data;
    const agenteLigado = agenteLigadoPara(usuario.email);

    if (confirmar) {
      if (!agenteLigado) return jsonResponse({ error: "Indisponível" }, 403);
      const db = createServiceClient();
      if (!db) return jsonResponse({ error: "Indisponível" }, 503);
      const inicio = Date.now();
      const resultado = await confirmarProposta(db, authenticatedUserId, confirmar.proposta_id, async (proposta) => {
        const indisponivel = recusaDaAcao(proposta.action);
        if (indisponivel) return { ok: false, message: indisponivel };
        const resultado = await executarAcaoConfirmada(db, authenticatedUserId, req.headers.get("Authorization") ?? "",
          proposta.action as AcaoConfirmavel, { ...proposta.params, anuncio_id: proposta.publication_id }, proposta.snapshot);
        console.info("tilo confirmacao", JSON.stringify({ userId: authenticatedUserId, proposta_id: proposta.id,
          publication_id: proposta.publication_id, acao: proposta.action, ok: resultado.ok,
          incerto: resultado.incerto === true, horario: new Date().toISOString() }));
        registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: `ferramenta:${proposta.action}:confirmada`,
          duracaoMs: Date.now() - inicio, erro: resultado.ok ? null : resultado.message.slice(0, 200) });
        return resultado;
      }, (proposta) => conferirResultadoIncerto(db, authenticatedUserId, proposta));
      return jsonResponse({ ...resultado, message: polirFalaDoTilo(resultado.message) });
    }

    if (!messages?.length) return jsonResponse({ error: "messages obrigatório" }, 400);

    const normalizedMessages: ChatMessage[] = messages.map((message) => ({
      role: message.role === "assistant" ? "assistant" : "user",
      content: String(message.content ?? ""),
      product_data: (message.product_data ?? null) as ChatMessage["product_data"],
    }));
    const lastUserMessage = getLastUserMessage(normalizedMessages);
    const usarFotos = deveUsarFotos(normalizedMessages, authenticatedUserId);
    const mensagensDoRoteiro = historicoDoRoteiro(normalizedMessages, authenticatedUserId);

    const serviceClient = createServiceClient();
    const [quota, memoria] = await Promise.all([
      checarQuotaAtlas(serviceClient, authenticatedUserId),
      lerMemoria(serviceClient, authenticatedUserId),
    ]);

    // Memória do Tilo (_shared/atlas-memoria.ts): depois de cada resposta, o
    // modelo mais barato atualiza o que o Tilo sabe do lojista, sem segurar a resposta.
    const lembrar = (respostaDoTilo: string) => {
      if (usarFotos) return;
      const chave = Deno.env.get("LOVABLE_API_KEY");
      if (!chave) return;
      emSegundoPlano(
        atualizarMemoria(serviceClient, authenticatedUserId, memoria, { usuario: lastUserMessage, tilo: respostaDoTilo }, {
          apiKey: chave,
          onUso: ({ data, duracaoMs, erro }) =>
            registrarUso({
              userId: authenticatedUserId,
              origem: "modelo",
              etapa: ATLAS_ETAPA_MEMORIA,
              modelo: MODELO_MEMORIA,
              uso: lerUsoDoModelo(data),
              duracaoMs,
              erro: erro ?? null,
            }),
        }),
      );
    };

    // Respostas prontas continuam fora do chat, exceto as categorias reais do
    // catálogo: essa etapa pede escolhas curtas e precisa preservar os botões.
    const semRespostasProntas = <T extends Record<string, unknown>>(body: T): T => {
      const briefing = body.briefing;
      const escolhendoCategorias = !!briefing && typeof briefing === "object" &&
        (briefing as { etapa?: unknown }).etapa === "categorias";
      return Array.isArray(body.actions) && !escolhendoCategorias
        ? { ...body, actions: (body.actions as Array<{ type?: string }>).filter((a) => a?.type !== "quick_reply") }
        : body;
    };

    // Toda resposta leva o saldo do dia junto: é o que a UI mostra em
    // "restam X mensagens hoje" sem precisar de uma segunda chamada.
    const responder = (body: Record<string, unknown>, status = 200, guardarNaMemoria = true) => {
      const limpo = polirRespostaDoTilo(semRespostasProntas(body));
      if (guardarNaMemoria && typeof limpo.message === "string") lembrar(limpo.message);
      return jsonResponse({ ...limpo, quota }, status);
    };

    if (isUnsafeRequest(lastUserMessage)) {
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "recusa" });
      return responder(refusalResponse(), 200, false);
    }

    // Criar loja continua no roteiro determinístico mesmo com o agente ligado.
    // Assim categorias, totais e produtos vêm do catálogo, não de uma resposta inventada.
    const ultimaDoAtlas = getLastAssistantMessage(mensagensDoRoteiro);
    const briefingAtual = lerBriefing(ultimaDoAtlas?.product_data?.briefing);
    const contarNoCatalogo = async (b: BriefingDaLoja) => {
      if (!serviceClient) return -1;
      const termos = b.termos.map((t) => t.replace(/[^a-z0-9à-ÿ]/gi, "")).filter((t) => t.length >= 3);
      if (b.nicho !== NICHO_GERAL && termos.length === 0) return 0;
      let consulta = serviceClient.from("catalog_products").select("id").eq("is_active", true).eq("is_blocked", false).gt("stock_quantity", 0);
      if (b.nicho !== NICHO_GERAL) consulta = consulta.or(termos.map((t) => `category.ilike.%${t}%,title.ilike.${t}%`).join(","));
      const { data, error } = await consulta.limit(8);
      if (error) return -1;
      return data?.length ?? 0;
    };
    const cartaoDeProdutosDaLoja = (ultimaDoAtlas?.product_data?.actions ?? []).find((acao): acao is StoreProductsAction => acao.type === "store_products");
    const idsOferecidos = new Set(cartaoDeProdutosDaLoja?.products.map((p) => p.product_id) ?? []);
    const escolhaDaLoja = {
      ativa: !!cartaoDeProdutosDaLoja,
      ids: (produtosDaLoja ?? []).filter((id) => idsOferecidos.has(id)),
    };
    let respostaDaLoja = null;
    if (!usarFotos && briefingAtual) respostaDaLoja = await continuarLoja(lastUserMessage, briefingAtual, contarNoCatalogo, catalogoDireto, escolhaDaLoja);
    else if (!usarFotos && (ultimaDoAtlas?.content ?? "").includes(PERGUNTA_LOJA_NOVA)) respostaDaLoja = comecarLoja(lastUserMessage);
    else if (!usarFotos && pedeLoja(lastUserMessage)) respostaDaLoja = comecarLoja(lastUserMessage);
    if (respostaDaLoja && !(await ehAdmin(serviceClient, authenticatedUserId, usuario.email))) {
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "loja_so_admin" });
      return responder(LOJA_EM_BREVE);
    }
    if (respostaDaLoja) {
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: `loja_${respostaDaLoja.briefing?.etapa ?? "inicio"}` });
      return responder({ message: respostaDaLoja.message, actions: respostaDaLoja.actions, briefing: respostaDaLoja.briefing });
    }

    const contextoComFotos = async (janelaRecente?: number) => {
      const seguras = sanitizeUnsafeHistory(normalizedMessages);
      const preparo = prepararFotos(seguras, authenticatedUserId);
      const temFotos = preparo.recentes.length > 0;
      const janela = await montarJanelaDeContexto(temFotos ? preparo.textuais : seguras, {
        apiKey: Deno.env.get("LOVABLE_API_KEY") ?? "",
        ...(janelaRecente ? { janelaRecente } : {}),
        onUso: ({ data, duracaoMs, erro }) => registrarUso({ userId: authenticatedUserId, origem: "modelo", etapa: ATLAS_ETAPA_RESUMO, modelo: MODELO_RESUMO, uso: lerUsoDoModelo(data), duracaoMs, erro: erro ?? null }),
      });
      if (!temFotos) return { ...janela, mensagens: janela.mensagens.map((m) => m.role === "assistant" ? { role: "assistant" as const, content: m.content } : { role: "user" as const, content: m.content }), falhas: 0, abertas: 0 };
      const fotos = await juntarFotos(preparo, janela, async (caminho) => {
        if (!serviceClient) return null;
        const { data, error } = await serviceClient.storage.from("tilo-fotos").download(caminho);
        return error ? null : data;
      });
      return { ...janela, ...fotos };
    };
    // Photos consume the same daily quota; failures do not claim visual access.
    if (usarFotos && !quota.permitido) return responder({ message: mensagemDeQuotaEsgotada(quota), actions: [], quotaExcedida: true }, 200, false);

    // Tilo agente (flag TILO_AGENTE): as demais mensagens vão ao modelo com
    // ferramentas. Recusa de segurança, cota e o roteiro de loja continuam antes.
    if (agenteLigado) {
      if (!quota.permitido) {
        registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "quota_esgotada" });
        return responder({ message: mensagemDeQuotaEsgotada(quota), actions: [], quotaExcedida: true }, 200, false);
      }
      const perfil = await buscarPerfilDaConversa(serviceClient, authenticatedUserId, memoria);
      const pagina = pageContext && typeof pageContext === "object" ? (pageContext as PageContext) : null;
      const contexto = await montarContextoDoLojista({
        db: serviceClient,
        userId: authenticatedUserId,
        perfil: { nome: perfil.nome, experiencia: perfil.experiencia, nichoConhecido: perfil.nicho?.label ?? null },
        memoria,
        rota: pagina?.rota ?? null,
        nomeDaTela: pagina?.nome ?? null,
        mensagensRestantesHoje: quota.restantes,
      });
      const escolhido =
        produtoSelecionado && typeof produtoSelecionado === "object" && typeof produtoSelecionado.id === "string"
          ? `\nA pessoa acabou de escolher no catálogo o produto ${String(produtoSelecionado.nome ?? "").slice(0, 120)} (produto_id ${String(produtoSelecionado.id).slice(0, 60)}).`
          : "";
      const janela = await contextoComFotos(20);
      if (usarFotos && janela.falhas) return responder({ message: FOTO_INDISPONIVEL, actions: [], ...(briefingAtual ? { briefing: briefingAtual } : {}) }, 200, false);
      const ctx: ContextoDaFerramenta = {
        db: serviceClient,
        userId: authenticatedUserId,
        authHeader: req.headers.get("Authorization") ?? "",
        acoes: [],
        memoriaAtualizada: false,
        quotaRestante: quota.restantes,
        fluxoApi: await fluxoApiLiberado(serviceClient, authenticatedUserId),
      };
      const quotaDepois = quota.limite === null
        ? quota
        : { ...quota, usadas: quota.usadas + 1, restantes: Math.max(0, quota.limite - quota.usadas - 1) };

      const executar = async (emitir: (e: EventoDoAgente) => void) => {
        const inicio = Date.now();
        const r = await rodarAgente({
          contexto: contexto + escolhido,
          resumo: janela.resumo,
          conversa: janela.mensagens,
          ctx,
          incluirAcoes: true,
          emitir,
          aoUsarFerramenta: (nome, ms, erro, evidencia) => {
            registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: `ferramenta:${nome}`, duracaoMs: ms, erro });
            console.info("tilo ferramenta", JSON.stringify({ userId: authenticatedUserId, nome, ms, erro, evidencia: evidenciaSegura(evidencia) }));
          },
        });
        registrarUso({
          userId: authenticatedUserId,
          origem: "modelo",
          etapa: "agente",
          modelo: MODELO_DO_AGENTE,
          uso: { entrada: r.uso.entrada, saida: r.uso.saida, cache: r.uso.cache, total: r.uso.total },
          duracaoMs: Date.now() - inicio,
          erro: r.erro,
        });
        if (!r.memoriaAtualizada) lembrar(r.message);
        console.info("tilo resposta", JSON.stringify({ userId: authenticatedUserId, modo: "agente",
          ferramentas: r.ferramentasUsadas.length, erro: r.erro,
          frases: (r.message.replace(/\d+[.,]\d+/g, "numero").match(/[^.!?]+(?:[.!?]+|$)/g) ?? []).length,
          horario: new Date().toISOString() }));
        return {
          message: r.message,
          actions: r.actions.filter((a) => a.type !== "quick_reply"),
          memoriaAtualizada: r.memoriaAtualizada,
          quota: quotaDepois,
          ...(usarFotos && briefingAtual ? { briefing: briefingAtual } : {}),
        };
      };

      if (querStream !== true) return jsonResponse(await executar(() => {}));

      const codificador = new TextEncoder();
      const corpo = new ReadableStream<Uint8Array>({
        async start(controller) {
          const enviarEvento = (evento: unknown) => controller.enqueue(codificador.encode(`data: ${JSON.stringify(evento)}\n\n`));
          try {
            const final = await executar(enviarEvento);
            enviarEvento({ type: "fim", ...final });
          } catch (e) {
            console.error("tilo agente: stream falhou", e);
            enviarEvento({ type: "fim", message: "Não consegui responder agora. Tenta de novo em um minuto?", actions: [], quota });
          } finally {
            controller.close();
          }
        },
      });
      return new Response(corpo, {
        headers: { ...corsHeaders, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" },
      });
    }

    // Sequência "vender no Mercado Livre" (vendaNoMl.ts): vem antes do FAQ, que
    // respondia "achar produto" só com um link para o catálogo. Produto escolhido
    // na vitrine também entra aqui e vira o anúncio pronto (`ml_listing`).
    const produtoDaVitrine =
      produtoSelecionado && typeof produtoSelecionado === "object" && typeof produtoSelecionado.id === "string"
        ? { id: String(produtoSelecionado.id), nome: String(produtoSelecionado.nome ?? "o produto escolhido").slice(0, 120) }
        : null;
    const respostaDaVenda = usarFotos ? null : await responderVendaNoMl({
      mensagem: lastUserMessage,
      ultimaDoAtlas: ultimaDoAtlas?.content ?? "",
      produto: produtoDaVitrine,
      nome: produtoDaVitrine || querVenderNoMl(lastUserMessage) || (ultimaDoAtlas?.content ?? "").includes(PERGUNTA_DO_NICHO)
        ? await buscarPrimeiroNome(serviceClient, authenticatedUserId)
        : null,
      // Tudo zero = a consulta falhou (fetchInternalCatalogSignals devolve
      // zeros): fica sem contagem, para o Tilo não dizer "pouca coisa" à toa.
      contarNichos: async () => {
        const sinais = await fetchInternalCatalogSignals(serviceClient);
        return sinais.some((sinal) => sinal.catalogCount > 0)
          ? new Map(sinais.map((sinal) => [sinal.nicheId, sinal.catalogCount]))
          : new Map();
      },
    });
    if (respostaDaVenda) {
      const etapa = respostaDaVenda.actions.some((a) => a.type === "ml_listing")
        ? "venda_anuncio"
        : respostaDaVenda.actions.some((a) => a.type === "open_showcase")
          ? "venda_vitrine"
          : "venda_nicho";
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa });
      return responder(respostaDaVenda);
    }

    // "Como você está?" é só conversa, sem empurrar guia, catálogo ou ações.
    if (!usarFotos && isHowAreYou(lastUserMessage)) {
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "conversa_solta" });
      return responder(conversationalAsideResponse());
    }

    // Outras conversas livres seguem para o modelo, com o perfil e a memória.


    // FAQ resolvido em código: dúvida de navegação repetida não precisa de modelo.
    // Só entra quando não há guia em andamento, para não cortar um passo no meio.
    const guiaEmAndamento = /passo \d de 4/i.test(getLastAssistantMessage(mensagensDoRoteiro)?.content ?? "");
    if (!usarFotos && !guiaEmAndamento) {
      const faq = resolveAtlasFaq(lastUserMessage);
      if (faq) {
        registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: `faq_${faq.id}` });
        return responder({ message: faq.message, actions: faq.actions ?? [] });
      }
    }


    const produtoDoCatalogo =
      produtoSelecionado && typeof produtoSelecionado === "object" && typeof produtoSelecionado.id === "string"
        ? {
            id: String(produtoSelecionado.id),
            nome: String(produtoSelecionado.nome ?? "produto do catálogo"),
            categoria: String(produtoSelecionado.categoria ?? "sem categoria"),
            preco: Number(produtoSelecionado.preco ?? Number.NaN),
            imagem: safeImageUrl(produtoSelecionado.imagem),
          }
        : null;

    // Usuário travado ("não sei o que fazer", "e agora?", "estou perdido"):
    // antes isso caía no modelo e voltava um parágrafo genérico. Agora vira o
    // convite ao guia, com o botão que o inicia. Só fora do guia e sem produto
    // escolhido, para não interromper quem já está no meio do fluxo.
    const contagemDeMensagensDoUsuario = normalizedMessages.filter((m) => m.role !== "assistant").length;
    if (
      !usarFotos &&
      !guiaEmAndamento &&
      !produtoDoCatalogo &&
      !isBeginnerTrigger(lastUserMessage, contagemDeMensagensDoUsuario) &&
      isLostOrUnsure(lastUserMessage)
    ) {
      const nomeDoUsuario = await buscarPrimeiroNome(serviceClient, authenticatedUserId);
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "convite_guia" });
      return responder(offerBeginnerGuideResponse(nomeDoUsuario));
    }

    const beginnerGuideResponse = usarFotos ? null : await maybeHandleBeginnerGuide(
      mensagensDoRoteiro,
      authenticatedUserId,
      produtoDoCatalogo,
      memoria,
    );
    if (beginnerGuideResponse) {
      // Log de auditoria: permite conferir no log qual texto exato o guia
      // devolveu (sem depender de teste manual, que pode pegar thread antiga).
      console.log(
        `[atlas-chat][guia] build=${GUIA_BUILD} etapa=${etapaDaRespostaDoGuia(beginnerGuideResponse)} texto=${JSON.stringify(beginnerGuideResponse.message.slice(0, 400))}`,
      );
      registrarUso({
        userId: authenticatedUserId,
        origem: "codigo",
        etapa: etapaDaRespostaDoGuia(beginnerGuideResponse),
      });
      return responder(beginnerGuideResponse);
    }

    const safeMessagesForModel = sanitizeUnsafeHistory(normalizedMessages);
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const navAction = resolveNavigationAction(lastUserMessage);
    const productAction = await fetchProductCardAction(lastUserMessage);
    const paginaAtual =
      pageContext && typeof pageContext === "object"
        ? (pageContext as PageContext)
        : null;
    const perfilDoUsuario = await buscarPerfilDaConversa(serviceClient, authenticatedUserId, memoria);
    const primeiroNomeDoUsuario = perfilDoUsuario.nome;
    const nomeContextMessage = primeiroNomeDoUsuario
      ? `O primeiro nome do usuário é ${primeiroNomeDoUsuario}. Use só de vez em quando, nunca em toda resposta.`
      : null;
    const perfilContextMessage =
      `Experiência informada no cadastro: ${perfilDoUsuario.experiencia}. ` +
      (perfilDoUsuario.experiencia === "experiente"
        ? "Seja direto, não explique o básico e foque no próximo resultado."
        : perfilDoUsuario.experiencia === "iniciante"
          ? "Explique um passo de cada vez, com palavras simples e encorajamento."
          : "Não presuma experiência; seja simples sem alongar a explicação.") +
      (perfilDoUsuario.nicho
        ? ` Nicho já conhecido: ${perfilDoUsuario.nicho.label}. Não pergunte de novo; confirme se for usar essa informação.`
        : "");
    const pageContextMessage =
      paginaAtual?.nome || paginaAtual?.rota
        ? `Contexto atual da interface: o usuário está em ${paginaAtual.nome ?? "uma tela da Velo"} (${paginaAtual.rota ?? "rota não informada"}). Use isso apenas se ajudar a responder a última mensagem.${
            paginaAtual.proximoPasso
              ? ` Ele acabou de chegar nessa tela por um botão seu, então responda ESPECIFICAMENTE sobre ela, sem texto genérico: o próximo passo concreto aqui é ${paginaAtual.proximoPasso} Explique isso em até 3 frases curtas, com os nomes reais dos botões da tela.`
              : ""
          }`
        : null;

    if (!LOVABLE_API_KEY) {
      registrarUso({
        userId: authenticatedUserId,
        origem: "codigo",
        etapa: "fallback_sem_chave",
        erro: "LOVABLE_API_KEY ausente",
      });
      const fallback = fallbackReply(lastUserMessage);
      return responder({
        ...fallback,
        actions: mergeActions(fallback.actions, [navAction, productAction]),
      });
    }

    // Daqui para baixo a resposta custa modelo. É o único ponto que consome cota.
    if (!quota.permitido) {
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "quota_esgotada" });
      return responder({
        message: mensagemDeQuotaEsgotada(quota),
        actions: [],
        quotaExcedida: true,
      });
    }

    // Conversa longa: mantém as últimas cruas e resume o excedente uma vez.
    const janela = await contextoComFotos();
    if (usarFotos && janela.falhas) return responder({ message: FOTO_INDISPONIVEL, actions: [], ...(briefingAtual ? { briefing: briefingAtual } : {}) }, 200, false);

    const rota = escolherModeloDoAtlas(lastUserMessage, {
      temNavegacao: Boolean(navAction),
      historicoLongo: safeMessagesForModel.length > LIMITE_PARA_RESUMIR,
    });

    const inicioDaChamada = Date.now();
    let data: { texto: string; usage: unknown };
    try {
      data = await responderModeloNormal([
        { role: "system", content: ATLAS_SYSTEM_PROMPT },
        ...(janela.abertas || janela.falhas ? [{ role: "system" as const, content: PROMPT_FOTOS }] : []),
        ...(janela.resumo ? [{ role: "system" as const, content: `Resumo do que já foi conversado antes:\n${janela.resumo}` }] : []),
        ...(mensagemDaMemoria(memoria) ? [{ role: "system" as const, content: mensagemDaMemoria(memoria)! }] : []),
        ...(nomeContextMessage ? [{ role: "system" as const, content: nomeContextMessage }] : []),
        { role: "system", content: perfilContextMessage },
        ...(pageContextMessage ? [{ role: "system" as const, content: pageContextMessage }] : []),
        ...janela.mensagens,
      ], rota.rota === "robusto");
    } catch (e) {
      const erro = e instanceof GatewayError ? e.code : "falha_do_modelo";
      console.error("atlas-chat gateway error", erro);
      registrarUso({ userId: authenticatedUserId, origem: "codigo", etapa: "fallback_gateway", modelo: rota.modelo, duracaoMs: Date.now() - inicioDaChamada, erro });
      if (usarFotos) return responder({ message: "Não consegui analisar a foto agora, pode tentar novamente?", actions: [], ...(briefingAtual ? { briefing: briefingAtual } : {}) }, 200, false);
      const fallback = fallbackReply(lastUserMessage);
      return responder({ ...fallback, actions: mergeActions(fallback.actions, [navAction, productAction]) });
    }

    // Único ponto do fluxo em que o texto vem do modelo, e o único que custa.
    registrarUso({
      userId: authenticatedUserId,
      origem: "modelo",
      etapa: `pergunta_livre_${rota.rota}`,
      modelo: rota.modelo,
      uso: lerUsoDoModelo(data),
      duracaoMs: Date.now() - inicioDaChamada,
    });

    const rawMessage: string =
      data.texto ||
      "Desculpe, não consegui processar agora. Tente reformular sua pergunta.";
    const parsed = parseAtlasModelResponse(rawMessage);

    // A resposta acabou de consumir uma mensagem: a UI recebe o saldo já atualizado.
    const quotaDepois = quota.limite === null
      ? quota
      : { ...quota, usadas: quota.usadas + 1, restantes: Math.max(0, quota.limite - quota.usadas - 1) };

    lembrar(parsed.message);
    return jsonResponse({
      ...polirRespostaDoTilo(semRespostasProntas({ ...parsed, actions: mergeActions(parsed.actions, [navAction, productAction]) })),
      quota: quotaDepois,
      ...(usarFotos && briefingAtual ? { briefing: briefingAtual } : {}),
    });

  } catch (err) {
    console.error("atlas-chat error", err);
    registrarUso({
      userId: null,
      origem: "codigo",
      etapa: "erro",
      erro: err instanceof Error ? err.message.slice(0, 300) : "erro desconhecido",
    });
    return jsonResponse(
      {
        message:
          "Algo falhou do meu lado, e não foi nada que você fez. Tente escrever de novo com outras palavras. Eu continuo por aqui.",
        actions: [],
      },
      200,
    );
  }
});
