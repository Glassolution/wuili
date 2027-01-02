import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useNavigate } from "react-router-dom";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUp, ArrowUpRight, Check, ChevronDown, Copy, MoreHorizontal, Mic, Minimize2, Plus, Maximize2, PackageSearch, PlayCircle, SquarePen, ThumbsDown, ThumbsUp, X as CloseIcon } from "lucide-react";
import { Crown02Icon, SidebarLeftIcon } from "hugeicons-react";

import AtlasHistoryMenu from "@/components/dashboard/AtlasHistoryMenu";
import AtlasAvatarIcon from "@/components/dashboard/AtlasAvatarIcon";
import { RostoDoTilo, type ExpressaoDoTilo } from "@/components/tilo/RostoDoTilo";
import AtlasMessageText from "@/components/dashboard/AtlasMessageText";
import AtlasThinkingText from "@/components/dashboard/AtlasThinkingText";
import { useAuth } from "@/contexts/AuthContext";
import MemoriaDoTilo from "@/components/dashboard/MemoriaDoTilo";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import { salvarRetornoMl } from "@/lib/mlOauthRetorno";
import { veloToast } from "@/components/ui/velo-toast";
import AtlasPublishComposer from "@/components/dashboard/AtlasPublishComposer";
import AtlasAnuncioPronto from "@/components/dashboard/AtlasAnuncioPronto";
import TiloAbrirSuporte from "@/components/dashboard/TiloAbrirSuporte";
import { TiloConfirmarAcao } from "@/components/dashboard/TiloConfirmarAcao";
import TiloProdutosCarrossel from "@/components/dashboard/TiloProdutosCarrossel";
import AtlasProductCarousel from "@/components/dashboard/AtlasProductCarousel";
import AtlasEnviarLogo from "@/components/dashboard/AtlasEnviarLogo";
import AtlasBotaoCriarSite from "@/components/dashboard/AtlasBotaoCriarSite";
import AtlasEscolherCores from "@/components/dashboard/AtlasEscolherCores";
import AtlasConstrucaoDaLoja from "@/components/dashboard/AtlasConstrucaoDaLoja";
import { MAXIMO_DE_PRODUTOS_ESCOLHIDOS, pedidoDoBriefing } from "@/lib/briefingDaLoja";
import VideoTutorialModal from "@/components/dashboard/VideoTutorialModal";
import { TUTORIAL_CONTA_VENDEDOR } from "@/lib/tutorialMercadoLivre";
import { TILO_CREATE_ACTIONS } from "@/lib/tiloCreateActions";
import { textoDaBolha } from "@/lib/ideiaDaLanding";
import { BotaoDeFoto, FotosDaMensagem, PreviasDasFotos } from "@/components/tilo/FotosDoTilo";
import { useFotosDoTilo } from "@/hooks/useFotosDoTilo";
import { lerAnexos, TEXTO_SO_FOTO } from "@/lib/fotosDoTilo";
import { deveMostrarRespostasDeCategoria } from "@/lib/tiloRespostasRapidas";
import { useContaNoPainel } from "@/lib/contaNoPainel";
import { useContaSandbox } from "@/lib/contaSandbox";
import { usePlan } from "@/hooks/usePlan";
import { ofertaValendo, OFERTA_BOAS_VINDAS } from "@/lib/ofertaBoasVindas";
import { useFimDoTeste } from "@/lib/prazoDoTeste";
import {
  getMessageActions,
  useAtlasChat,
  useAtlasNavegacao,
  type AtlasMessage,
  type AtlasAction,
  type AtlasCreateStoreAction,
  type AtlasNavigationAction,
  type AtlasQuickReplyAction,
} from "@/contexts/AtlasChatContext";

/**
 * Painel do Tilo ancorado à direita.
 *
 * Fica montado no layout, e não dentro de uma página, para que a conversa
 * sobreviva à navegação: o usuário clica num atalho, a rota muda, e o painel
 * continua exatamente onde estava.
 */

export const LARGURA_PAINEL_ATLAS = 400;

const AssistantAvatar = () => (
  <AtlasAvatarIcon className="block" style={{ width: "100%", height: "100%" }} />
);

/*
  Texto das respostas. O plugin de tipografia do Tailwind não está ligado, então
  `prose` não fazia nada e as listas saíam sem marcador: o estilo vai aqui direto.
*/
/** Logo do "Criar meu site" guardada na aba (sessionStorage). */
const CHAVE_DA_LOGO = "velo:logo-da-loja";

const ESTILO_DA_RESPOSTA = [
  "max-w-none break-words text-[#1F1F1F]",
  "[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_strong]:font-semibold [&_strong]:text-[#0A0A0A] [&_em]:italic",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5",
  "[&_li]:my-1 [&_li]:pl-0.5 [&_li::marker]:text-[#A3A3A3]",
  "[&_h1]:mb-2 [&_h1]:mt-4 [&_h1]:text-[1.15em] [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-[1.08em] [&_h2]:font-semibold [&_h3]:mb-1.5 [&_h3]:mt-3 [&_h3]:font-semibold",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-[#E2E2DF] [&_blockquote]:pl-3 [&_blockquote]:text-[#5C5C5C]",
  "[&_code]:rounded-[5px] [&_code]:bg-[#F0F0EE] [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.9em]",
  "[&_hr]:my-4 [&_hr]:border-black/[0.08]",
].join(" ");

/** Tempo entre a pergunta e a resposta, pelos horários das próprias mensagens. */
const segundosPensando = (lista: AtlasMessage[], indice: number): number | null => {
  const resposta = lista[indice];
  for (let i = indice - 1; i >= 0; i -= 1) {
    if (lista[i].role !== "user") continue;
    const diferenca = (Date.parse(resposta.created_at) - Date.parse(lista[i].created_at)) / 1000;
    // Fora dessa faixa o número não diz nada (relógios diferentes, conversa retomada).
    if (!Number.isFinite(diferenca) || diferenca < 0 || diferenca > 300) return null;
    return Math.max(1, Math.round(diferenca));
  }
  return null;
};

/** Os olhos do Tilo no começo de cada resposta; o recuo alinha o desenho com o texto. */
const OlhosDaConversa = ({ expressao }: { expressao: ExpressaoDoTilo }) => (
  <RostoDoTilo expressao={expressao} largura={32} className="-ml-[5px] text-[#2563EB]" />
);

const RotuloPensou = ({ segundos, expressao = "contente" }: { segundos: number | null; expressao?: ExpressaoDoTilo }) => (
  <div className="mb-2 flex items-center gap-1.5 text-[13px] text-[#8A8A8A]">
    <OlhosDaConversa expressao={expressao} />
    <span>{segundos ? `Pensou por ${segundos}s` : "Tilo"}</span>
  </div>
);

const quandoFoi = (iso: string) => {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "";
  if (Date.now() - data.getTime() < 60_000) return "agora há pouco";
  return formatDistanceToNow(data, { addSuffix: true, locale: ptBR });
};

const BotaoDaResposta = ({
  rotulo,
  onClick,
  children,
}: {
  rotulo: string;
  onClick?: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    title={rotulo}
    aria-label={rotulo}
    className="grid h-7 w-7 place-items-center rounded-[7px] text-[#9A9A9A] transition-colors hover:bg-black/[0.05] hover:text-[#3A3A3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/10"
  >
    {children}
  </button>
);

const BotaoDaBarra = ({
  rotulo,
  onClick,
  ativo = false,
  children,
}: {
  rotulo: string;
  onClick: () => void;
  ativo?: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    title={rotulo}
    aria-label={rotulo}
    aria-pressed={ativo}
    className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-black/[0.06] hover:text-[#1F1F1F] ${ativo ? "bg-black/[0.07] text-[#1F1F1F]" : "text-[#3F3F46]"}`}
  >
    {children}
  </button>
);

const ItemDoMenu = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className="flex w-full items-center rounded-[8px] px-2.5 py-2 text-left text-[13px] text-[#1F1F1F] transition-colors hover:bg-black/[0.045]"
  >
    {children}
  </button>
);

/**
 * Atalhos do "+": só preenchem a caixa, a pessoa completa e envia.
 * "Criar uma loja" (`soAdmin`) aparece só para admins desde 28/11/2026: a
 * criação de loja ainda está em ajuste e a função `atlas-chat` também a trava.
 */
const COMECOS = [
  { rotulo: "Criar uma loja", texto: "Quero criar uma loja de ", soAdmin: true },
  { rotulo: "Achar um produto para vender", texto: "Me ajuda a achar um produto para vender de " },
  { rotulo: "Criar uma página de vendas", texto: "Quero uma página de vendas para " },
  { rotulo: "Vender no Mercado Livre", texto: "Quero começar a vender no Mercado Livre" },
];

/* Ditado pelo navegador (Chrome, Edge, Safari). Sem suporte, o microfone não aparece. */
type ResultadoDeVoz = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> };
type ReconhecimentoDeVoz = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((evento: ResultadoDeVoz) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
type ConstrutorDeVoz = new () => ReconhecimentoDeVoz;
const ReconhecedorDeVoz: ConstrutorDeVoz | undefined =
  typeof window === "undefined"
    ? undefined
    : (window as unknown as { SpeechRecognition?: ConstrutorDeVoz; webkitSpeechRecognition?: ConstrutorDeVoz })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: ConstrutorDeVoz }).webkitSpeechRecognition;

const formatMargin = (margin?: number | null) =>
  typeof margin === "number" && Number.isFinite(margin) ? `${Math.round(margin)}% de margem` : "Margem a verificar";

const formatPrice = (price?: number | null) =>
  typeof price === "number" && Number.isFinite(price)
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(price)
    : null;

type AtlasDockPanelProps = {
  /**
   * Tela do chat (modo centralizado, desktop): a sidebar some quando a conversa
   * começa e volta pelo botão do canto esquerdo da barra do topo.
   */
  sidebarVisivel?: boolean;
  onAlternarSidebar?: () => void;
};

const AtlasDockPanel = ({ sidebarVisivel = true, onAlternarSidebar }: AtlasDockPanelProps) => {
  const navigate = useNavigate();
  const upgradeModal = useUpgradeModal();
  const { user } = useAuth();
  // "Memória do Tilo": o que ele lembra do lojista entre conversas (02/12/2026).
  const [memoriaAberta, setMemoriaAberta] = useState(false);
  const { ehAdmin } = useContaNoPainel();
  const reduzirMovimento = useReducedMotion();
  const {
    aberto, modo, mensagens, enviando, carregandoConversa, erro, threadId, quota,
    fechar, novaConversa, enviar, abrirConversa, aoApagarConversa, construcao, criarLoja,
    respostaAoVivo, registrarResultadoDaAcao, pararResposta,
  } = useAtlasChat();
  // Logo enviada no cartão do chat (etapa "logo"): fica só no navegador e entra no "Criar meu site".
  const [logoDaLoja, setLogoDaLoja] = useState<string | null>(() => {
    try { return sessionStorage.getItem(CHAVE_DA_LOGO); } catch { return null; }
  });
  const guardarLogo = (logo: string | null) => {
    setLogoDaLoja(logo);
    try {
      if (logo) sessionStorage.setItem(CHAVE_DA_LOGO, logo);
      else sessionStorage.removeItem(CHAVE_DA_LOGO);
    } catch { /* sem espaço: a logo vale só enquanto a tela estiver aberta */ }
  };
  const navegarPeloAtlas = useAtlasNavegacao();

  const [texto, setTexto] = useState("");
  const fotos = useFotosDoTilo();
  const podeMandar = Boolean(texto.trim() || fotos.fotos.length) && !fotos.subindo;
  const [conectandoMl, setConectandoMl] = useState(false);
  const [copiadoId, setCopiadoId] = useState<string | null>(null);
  const [menuAberto, setMenuAberto] = useState<"iniciar" | "mais" | "criar" | null>(null);
  const [menuDoTitulo, setMenuDoTitulo] = useState(false);
  const tituloRef = useRef<HTMLDivElement>(null);
  // Pílula do topo (o "30% off" da referência): a oferta de boas-vindas quando
  // vale para a pessoa; senão "Upgrade", que some no Business pago.
  const { plano } = useContaNoPainel();
  const { plan: planoAtual } = usePlan();
  const fimDoTeste = useFimDoTeste();
  const previaDaOferta = useContaSandbox();
  const comOferta = ofertaValendo({
    contaCriadaEm: user?.created_at,
    jaPagou: planoAtual !== "gratis" && !fimDoTeste,
    previa: previaDaOferta,
  });
  const mostrarPilulaDePlano = comOferta || plano !== "business";
  const [ouvindo, setOuvindo] = useState(false);
  const barraRef = useRef<HTMLDivElement>(null);
  const ditadoRef = useRef<ReconhecimentoDeVoz | null>(null);
  const ditadoDisponivel = Boolean(ReconhecedorDeVoz);

  // Fecha o menu ao clicar fora dele ou apertar Esc.
  useEffect(() => {
    if (!menuAberto) return;
    const fora = (e: MouseEvent) => {
      if (!barraRef.current?.contains(e.target as Node)) setMenuAberto(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuAberto(null);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [menuAberto]);

  useEffect(() => {
    if (!menuDoTitulo) return;
    const fora = (e: MouseEvent) => {
      if (!tituloRef.current?.contains(e.target as Node)) setMenuDoTitulo(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuDoTitulo(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [menuDoTitulo]);

  // Para de ouvir se o painel fechar.
  useEffect(() => {
    if (!aberto) ditadoRef.current?.stop();
  }, [aberto]);
  useEffect(() => () => ditadoRef.current?.stop(), []);

  const preencher = (inicio: string) => {
    setMenuAberto(null);
    setTexto(inicio);
    window.requestAnimationFrame(() => {
      const campo = campoRef.current;
      if (!campo) return;
      campo.focus();
      campo.setSelectionRange(inicio.length, inicio.length);
    });
  };

  const alternarDitado = () => {
    if (ouvindo) {
      ditadoRef.current?.stop();
      return;
    }
    if (!ReconhecedorDeVoz) return;
    const base = texto.trim();
    const voz = new ReconhecedorDeVoz();
    voz.lang = "pt-BR";
    voz.interimResults = true;
    voz.continuous = true;
    voz.onresult = (evento) => {
      const falado = Array.from(evento.results)
        .map((r) => r[0]?.transcript ?? "")
        .join("")
        .trim();
      setTexto(base ? `${base} ${falado}` : falado);
    };
    voz.onend = () => {
      setOuvindo(false);
      ditadoRef.current = null;
      campoRef.current?.focus();
    };
    voz.onerror = () => {
      setOuvindo(false);
      veloToast.error("Não consegui usar o microfone. Confira a permissão do navegador.");
    };
    ditadoRef.current = voz;
    try {
      voz.start();
      setOuvindo(true);
    } catch {
      setOuvindo(false);
    }
  };

  const copiarConversa = async () => {
    const tudo = mensagens
      .map((m) => `${m.role === "user" ? "Você" : "Tilo"}: ${m.content}`)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(tudo);
      veloToast.success("Conversa copiada");
    } catch {
      veloToast.error("Não foi possível copiar");
    }
  };
  const fimDaListaRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);

  const nomeDoUsuario =
    (typeof user?.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()) ||
    user?.email ||
    "";
  const inicialDoUsuario = (nomeDoUsuario.trim()[0] ?? "V").toUpperCase();

  const copiar = async (mensagem: AtlasMessage) => {
    try {
      await navigator.clipboard.writeText(mensagem.content);
      setCopiadoId(mensagem.id);
      window.setTimeout(() => setCopiadoId((atual) => (atual === mensagem.id ? null : atual)), 1600);
    } catch {
      veloToast.error("Não foi possível copiar");
    }
  };

  // A caixa cresce com o texto até o limite (max-h no CSS) e depois rola.
  useEffect(() => {
    const campo = campoRef.current;
    if (!campo) return;
    campo.style.height = "auto";
    campo.style.height = `${Math.min(campo.scrollHeight, 200)}px`;
  }, [texto, aberto]);

  useEffect(() => {
    fimDaListaRef.current?.scrollIntoView({ behavior: reduzirMovimento ? "auto" : "smooth", block: "end" });
  }, [mensagens.length, enviando, reduzirMovimento, fotos.fotos.length]);

  useEffect(() => {
    if (aberto && !enviando) campoRef.current?.focus();
  }, [aberto, enviando]);

  const conectarMercadoLivre = async () => {
    if (conectandoMl) return;
    setConectandoMl(true);
    try {
      // Mesma aba: ao voltar, o Tilo reabre a conversa exatamente onde parou.
      salvarRetornoMl({
        origem: "atlas",
        rota: `${window.location.pathname}${window.location.search}`,
        threadId,
      });
      await startMercadoLivreOAuth({ novaAba: false });
      setConectandoMl(false);
    } catch (e) {
      setConectandoMl(false);
      veloToast.error(e instanceof Error ? e.message : "Não foi possível abrir a conexão com o Mercado Livre");
    }
  };

  const submeter = (evento: Pick<FormEvent, "preventDefault">) => {
    evento.preventDefault();
    const conteudo = texto.trim();
    if (!podeMandar || enviando) return;
    const anexos = fotos.retirar();
    setTexto("");
    void enviar(conteudo || TEXTO_SO_FOTO, undefined, undefined, undefined, anexos);
  };

  const primeira = mensagens.find((m) => m.role === "user")?.content;
  const titulo = primeira === TEXTO_SO_FOTO ? "Foto enviada" : primeira ? textoDaBolha(primeira) : "Conversa com o Tilo";
  // Declarado antes de `renderAcoes` porque o carrossel de produtos usa a
  // largura do painel para decidir o tamanho dos cards.
  const lateral = modo === "lateral";
  const [tutorialAberto, setTutorialAberto] = useState(false);

  const renderAcoes = (mensagem: AtlasMessage) => {
    const acoes = getMessageActions(mensagem);
    // A etapa "logo" vem sem ações: o cartão "Enviar logo" aparece mesmo assim.
    const pedeLogo = mensagem.product_data?.briefing?.etapa === "logo" && mensagens[mensagens.length - 1]?.id === mensagem.id;
    if (acoes.length === 0 && !pedeLogo) return null;

    const atalhos = acoes.filter(
      (a): a is AtlasNavigationAction => a.type === "navigation" && a.variant === "primary",
    );
    // A conversa continua sem respostas prontas, exceto na escolha de categorias.
    // Só a mensagem mais recente tem botões clicáveis; nas outras etapas, nada muda.
    const respostasDeCategoria = deveMostrarRespostasDeCategoria(
      mensagem.product_data?.briefing?.etapa,
      mensagens[mensagens.length - 1]?.id === mensagem.id,
    )
      ? acoes.filter((a): a is AtlasQuickReplyAction => a.type === "quick_reply")
      : [];
    const pedidoDeLoja = acoes.find((a): a is AtlasCreateStoreAction => a.type === "create_store");
    const produtosDaLoja = acoes.find((a): a is Extract<AtlasAction, { type: "store_products" }> => a.type === "store_products");
    const demais = acoes.filter(
      (a): a is Exclude<AtlasAction, AtlasQuickReplyAction | AtlasCreateStoreAction | Extract<AtlasAction, { type: "store_products" }>> =>
        a.type !== "quick_reply" &&
        a.type !== "create_store" &&
        a.type !== "store_products" &&
        a.type !== "product_card" &&
        !(a.type === "navigation" && a.variant === "primary"),
    );
    const produtosSugeridos = acoes.filter(
      (a): a is Extract<AtlasAction, { type: "product_card" }> => a.type === "product_card",
    );

    return (
      <div className="mt-4 flex flex-col gap-2">
        {produtosDaLoja && (
          <>
            <TiloProdutosCarrossel
              compacto={lateral}
              onAbrir={(rota) => navigate(rota)}
              varios={{
                maximo: MAXIMO_DE_PRODUTOS_ESCOLHIDOS,
                onConfirmar: (selecionados) => void enviar(
                  `Escolhi estes produtos para a loja: ${selecionados.map((p) => p.titulo).join(", ")}`,
                  undefined,
                  undefined,
                  selecionados.map((p) => p.id),
                ),
              }}
              produtos={produtosDaLoja.products.map((a) => ({
                id: a.product_id,
                titulo: a.product?.title ?? "Produto do catálogo Velo",
                imagem: a.product?.image_url,
                preco: formatPrice(a.product?.suggested_price),
                margem: typeof a.product?.margin_percent === "number" ? formatMargin(a.product.margin_percent) : null,
                rota: a.product?.route ?? `/dashboard/catalogo/${a.product_id}`,
              }))}
            />
            <button
              type="button"
              disabled={enviando}
              onClick={() => void enviar("Escolhe por mim")}
              className="inline-flex w-fit items-center rounded-lg border border-input bg-background px-3 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
            >
              Escolhe por mim
            </button>
          </>
        )}
        {produtosSugeridos.length > 0 && (
          <TiloProdutosCarrossel
            compacto={lateral}
            onAbrir={(rota) => navigate(rota)}
            onEscolher={(p) => void enviar(`Quero publicar este produto: ${p.titulo} (código ${p.id})`)}
            produtos={produtosSugeridos.map((a) => ({
              id: a.product_id,
              titulo: a.product?.title ?? "Produto do catálogo Velo",
              imagem: a.product?.image_url,
              preco: formatPrice(a.product?.suggested_price),
              margem: typeof a.product?.margin_percent === "number" ? formatMargin(a.product.margin_percent) : null,
              rota: a.product?.route ?? `/dashboard/catalogo/${a.product_id}`,
            }))}
          />
        )}
        {demais.map((acao, i) => {
          if (acao.type === "navigation") {
            return (
              <button
                key={`nav-${acao.route}-${i}`}
                type="button"
                onClick={() => void navegarPeloAtlas(acao.route)}
                className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border !border-[#E4E7EC] bg-white px-3 py-1.5 text-left text-[12px] font-semibold text-[#353535] transition-colors hover:bg-[#F7F8FA]"
              >
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={2.2} />
                <span className="truncate">{acao.label}</span>
              </button>
            );
          }

          // Publicação conduzida dentro da conversa: título, lucro, descrição e
          // o botão que publica, tudo na própria mensagem.
          if (acao.type === "publish_ml") {
            return (
              <AtlasPublishComposer
                key={`pub-${acao.product_id}-${i}`}
                produtoId={acao.product_id}
                label={acao.label}
                compacto={lateral}
              />
            );
          }

          // Sequência nova (src/lib/vendaNoMl.ts): o Tilo monta o anúncio sozinho
          // e o "Publicar" abre o pagamento para quem ainda não tem plano.
          if (acao.type === "ml_listing") {
            return <AtlasAnuncioPronto key={`anuncio-${acao.product_id}-${i}`} produtoId={acao.product_id} compacto={lateral} />;
          }

          if (acao.type === "connect_ml") {
            return (
              <button
                key={`ml-${i}`}
                type="button"
                onClick={() => void conectarMercadoLivre()}
                disabled={conectandoMl}
                className="inline-flex w-fit max-w-full items-center rounded-full bg-[#2563EB] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-wait disabled:opacity-60"
              >
                {conectandoMl ? "Abrindo o Mercado Livre…" : acao.label}
              </button>
            );
          }

          // Quando o Mercado Livre recusa por conta inativa, o vídeo do passo a
          // passo fica ao lado da explicação — sem mandar a pessoa procurar.
          if (acao.type === "watch_tutorial") {
            return (
              <button
                key={`tutorial-${i}`}
                type="button"
                onClick={() => setTutorialAberto(true)}
                className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border !border-[#E4E7EC] bg-white px-3 py-1.5 text-left text-[12px] font-semibold text-[#353535] transition-colors hover:bg-[#F7F8FA]"
              >
                <PlayCircle className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={2.2} />
                <span className="truncate">{acao.label}</span>
              </button>
            );
          }

          // Tilo agente: mudança no anúncio só depois do Confirmar.
          if (acao.type === "confirm_action") {
            const indice = acoes.indexOf(acao);
            return (
              <TiloConfirmarAcao
                key={`confirmar-${acao.anuncio_id}-${i}`}
                acao={acao}
                compacto={lateral}
                onResultado={(resultado) => registrarResultadoDaAcao(mensagem.id, indice, resultado)}
              />
            );
          }

          // Suporte pelo Tilo (src/lib/tiloSuporte.ts): cartão que abre o atendimento.
          if (acao.type === "open_support") {
            return (
              <TiloAbrirSuporte
                key={`suporte-${i}`}
                mensagemId={mensagem.id}
                texto={acao.message}
                compacto={lateral}
              />
            );
          }

          // A vitrine do guia é parte da mensagem: o carrossel entra aqui
          // mesmo, em vez de um botão que abria um modal por cima da conversa.
          if (acao.type === "open_showcase") {
            return (
              <AtlasProductCarousel
                key={`vitrine-${i}`}
                nicho={acao.niche ?? null}
                compacto={lateral}
                animarBusca={mensagens[mensagens.length - 1]?.id === mensagem.id}
              />
            );
          }

          const produto = acao.product;

          const rota = produto?.route ?? `/dashboard/catalogo/${acao.product_id}`;
          const preco = formatPrice(produto?.suggested_price);

          return (
            <div
              key={`prod-${acao.product_id}-${i}`}
              className="flex w-full items-center gap-2.5 rounded-xl border !border-[#E4E7EC] bg-white p-2.5"
            >
              <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#F5F5F3]">
                {produto?.image_url ? (
                  <img src={produto.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <PackageSearch className="h-5 w-5 text-[#8A8A8A]" strokeWidth={1.8} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[12px] font-semibold leading-4 text-[#303030]">
                  {produto?.title ?? "Produto do catálogo Velo"}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                  <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                    {formatMargin(produto?.margin_percent)}
                  </span>
                  {preco ? <span className="text-[#858585]">{preco}</span> : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(rota)}
                className="shrink-0 rounded-full bg-[#2563EB] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                Ver
              </button>
            </div>
          );
        })}

        {pedidoDeLoja && (
          <AtlasBotaoCriarSite
            rotulo={pedidoDeLoja.label}
            onClick={() => criarLoja(pedidoDoBriefing(pedidoDeLoja.briefing, logoDaLoja))}
          />
        )}

        {atalhos.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {atalhos.map((acao, i) => (
              <button
                key={`atalho-${acao.route}-${i}`}
                type="button"
                onClick={() => void navegarPeloAtlas(acao.route)}
                className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-[8px] border !border-black/[0.1] bg-white px-3 text-[12.5px] font-medium text-[#1F1F1F] transition-colors duration-150 hover:!border-black/[0.18] hover:bg-[#F7F7F5]"
              >
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#8A8A8A]" strokeWidth={2} aria-hidden />
                <span className="truncate">{acao.label}</span>
              </button>
            ))}
          </div>
        )}


        {respostasDeCategoria.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5" aria-label="Categorias da loja">
            {respostasDeCategoria.map((acao, i) => (
              <button
                key={`categoria-${acao.label}-${i}`}
                type="button"
                disabled={enviando}
                onClick={() => void enviar(acao.message)}
                className="inline-flex h-8 max-w-full items-center rounded-lg border border-input bg-background px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-wait disabled:opacity-60"
              >
                <span className="truncate">{acao.label}</span>
              </button>
            ))}
          </div>
        )}

        {pedeLogo && (
          <AtlasEnviarLogo
            desativado={enviando}
            onEnviar={(logo) => {
              guardarLogo(logo);
              void enviar("Enviei a minha logo");
            }}
            onPular={() => {
              guardarLogo(null);
              void enviar("Não tenho logo");
            }}
          />
        )}

        {mensagem.product_data?.briefing?.etapa === "cores" && mensagens[mensagens.length - 1]?.id === mensagem.id && (
          <AtlasEscolherCores desativado={enviando} onEscolher={(texto) => void enviar(texto)} />
        )}
      </div>
    );
  };

  const painelInicial = reduzirMovimento
    ? false
    : lateral
      ? { opacity: 0, x: 32, clipPath: "inset(0 0 0 100%)", filter: "blur(4px)" }
      : { opacity: 0, scale: 0.992, filter: "blur(6px)" };
  const painelAnimado = lateral
    ? { opacity: 1, x: 0, clipPath: "inset(0 0 0 0%)", filter: "blur(0px)" }
    : { opacity: 1, x: 0, scale: 1, filter: "blur(0px)" };
  const painelSaida = reduzirMovimento
    ? { opacity: 0, transition: { duration: 0 } }
    : lateral
      ? { opacity: 0, x: 22, clipPath: "inset(0 0 0 100%)", filter: "blur(4px)" }
      : { opacity: 0, scale: 0.994, filter: "blur(5px)" };

  return (
    <AnimatePresence initial={false}>
      {aberto && (
        <motion.aside
          key={lateral ? "atlas-lateral" : "atlas-centralizado"}
          aria-label="Assistente Tilo"
          initial={painelInicial}
          animate={painelAnimado}
          exit={painelSaida}
          transition={{
            duration: reduzirMovimento ? 0 : lateral ? 0.46 : 0.34,
            ease: [0.22, 1, 0.36, 1],
            clipPath: { duration: reduzirMovimento ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] },
            opacity: { duration: reduzirMovimento ? 0 : 0.24, ease: "easeOut" },
          }}
          data-atlas-chat
          style={
            lateral
              ? {
                  width: `min(${LARGURA_PAINEL_ATLAS}px, calc(100vw - 24px))`,
                  minWidth: `min(${LARGURA_PAINEL_ATLAS}px, calc(100vw - 24px))`,
                  maxWidth: `min(${LARGURA_PAINEL_ATLAS}px, calc(100vw - 24px))`,
                }
              : undefined
          }
          className={
            lateral
              // Lateral é irmão do <main> no flex: ocupa a própria coluna e
                // encolhe o conteúdo em vez de cobrir os produtos.
                ? "relative z-[55] flex h-full shrink-0 flex-col overflow-hidden border-l border-black/[0.07] bg-white shadow-[-18px_0_48px_rgba(15,23,42,0.04)]"
              : // Centralizado cobre a área de conteúdo, como era antes de existir o
                // painel lateral. Sobrepõe em vez de empurrar para não redimensionar a
                // página que está atrás.
                "absolute inset-0 z-[60] flex flex-col bg-[#FBFBFA]"
          }
        >
      {lateral ? (
      <header className="flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-black/[0.06] px-4 sm:px-5">
          <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium tracking-[-0.01em] text-[#1F1F1F]">
            {titulo}
          </span>
          <div className="flex shrink-0 items-center gap-0.5 text-[#555]">
            <AtlasHistoryMenu
              userId={user?.id}
              activeThreadId={threadId}
              onSelectThread={abrirConversa}
              onThreadDeleted={aoApagarConversa}
            />
            <button
              type="button"
              onClick={novaConversa}
              className="grid h-8 w-8 place-items-center rounded-[8px] text-[#6B6B6B] transition-colors hover:bg-black/[0.05] hover:text-[#1F1F1F]"
              aria-label="Nova conversa"
            >
              <SquarePen className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>
            {/* Leva a conversa junto. Sem o id, a tela cheia abre sem thread,
                cria uma "Nova conversa" vazia e a pessoa acha que perdeu tudo —
                a conversa continuava no histórico, mas fora da tela. */}
            <button
              type="button"
              onClick={() => navigate(threadId ? `/dashboard/atlas/${threadId}` : "/dashboard/atlas")}
              className="grid h-8 w-8 place-items-center rounded-[8px] text-[#6B6B6B] transition-colors hover:bg-black/[0.05] hover:text-[#1F1F1F]"
              aria-label="Abrir em tela cheia"
            >
              <Maximize2 className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={fechar}
              className="grid h-8 w-8 place-items-center rounded-[8px] text-[#6B6B6B] transition-colors hover:bg-black/[0.05] hover:text-[#1F1F1F]"
              aria-label="Fechar o Tilo"
            >
              <CloseIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          </div>
        </header>
      ) : (
        /* Barra do topo do chat: um controle para a sidebar, marca, título da
           conversa e, à direita, a pílula do plano e o minimizar. */
        <header className="relative z-20 flex h-[56px] shrink-0 items-center justify-between gap-3 border-b border-black/[0.07] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5">
            {onAlternarSidebar && (
              <button
                type="button"
                onClick={onAlternarSidebar}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-[#6B6B6B] transition-colors hover:bg-black/[0.05] hover:text-[#1F1F1F]"
                aria-label={sidebarVisivel ? "Esconder a barra lateral" : "Mostrar a barra lateral"}
                aria-pressed={sidebarVisivel}
                title={sidebarVisivel ? "Esconder a barra lateral" : "Mostrar a barra lateral"}
              >
                <SidebarLeftIcon size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
            <img
              src="/landing/logo-96.webp"
              onError={(evento) => {
                const img = evento.currentTarget;
                if (!img.src.endsWith("/logo.png")) img.src = "/logo.png";
              }}
              alt="Velo"
              width={24}
              height={24}
              className="mx-1 h-6 w-6 shrink-0 object-contain"
            />
            <span aria-hidden className="mx-2 h-5 w-px shrink-0 bg-black/[0.1]" />
            <div ref={tituloRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => setMenuDoTitulo((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuDoTitulo}
                className="flex min-w-0 max-w-[min(440px,45vw)] items-center gap-2 rounded-[8px] py-1 pl-1 pr-1.5 transition-colors hover:bg-black/[0.04]"
              >
                <span className="min-w-0 truncate text-[15px] font-medium tracking-[-0.01em] text-[#1F1F1F]">{titulo}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-[#6B6B6B]" strokeWidth={1.8} aria-hidden />
              </button>
              {menuDoTitulo && (
                <div
                  role="menu"
                  className="absolute left-0 top-full z-10 mt-1.5 w-[240px] rounded-[12px] border border-black/[0.08] bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.18)]"
                >
                  <ItemDoMenu
                    onClick={() => {
                      setMenuDoTitulo(false);
                      novaConversa();
                    }}
                  >
                    Nova conversa
                  </ItemDoMenu>
                  <ItemDoMenu
                    onClick={() => {
                      setMenuDoTitulo(false);
                      void copiarConversa();
                    }}
                  >
                    Copiar a conversa
                  </ItemDoMenu>
                  <ItemDoMenu
                    onClick={() => {
                      setMenuDoTitulo(false);
                      setMemoriaAberta(true);
                    }}
                  >
                    Memória do Tilo
                  </ItemDoMenu>
                </div>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {mostrarPilulaDePlano && (
              <button
                type="button"
                onClick={() =>
                  comOferta
                    ? upgradeModal.open({ origin: "atlas-topo-oferta", ciclo: "annual" })
                    : upgradeModal.open({ origin: "atlas-topo" })
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[14.5px] font-medium text-[#EA6A12] transition-colors hover:bg-[#FFF4EC]"
              >
                <Crown02Icon size={17} strokeWidth={1.6} aria-hidden="true" />
                {comOferta ? `${OFERTA_BOAS_VINDAS.percentOff}% off` : "Upgrade"}
              </button>
            )}
            <button
              type="button"
              onClick={fechar}
              className="grid h-8 w-8 place-items-center rounded-[8px] text-[#6B6B6B] transition-colors hover:bg-black/[0.05] hover:text-[#1F1F1F]"
              aria-label="Minimizar a conversa"
              title="Minimizar"
            >
              <Minimize2 className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>
          </div>
        </header>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6">
        <div className={`flex flex-col gap-7 ${lateral ? "" : "mx-auto w-full max-w-[720px] pt-2"}`}>
          {mensagens.map((mensagem, indice) => (
            <Fragment key={mensagem.id}>
            <article className={mensagem.role === "user" ? "flex flex-col items-end gap-2" : "block"}>
              {mensagem.role === "user" ? (
                <>
                  <span
                    aria-hidden
                    className="grid h-6 w-6 place-items-center rounded-full bg-[#5B63D3] text-[11px] font-semibold text-white"
                  >
                    {inicialDoUsuario}
                  </span>
                  <FotosDaMensagem dados={mensagem.product_data} />
                  {!(mensagem.content === TEXTO_SO_FOTO && lerAnexos(mensagem.product_data).length > 0) && <div
                    className={`whitespace-pre-wrap break-words rounded-[10px] bg-[#F0F0EE] px-3.5 py-2.5 text-[#1F1F1F] ${lateral ? "max-w-[88%] text-[13px] leading-[1.55]" : "max-w-[75%] text-[14px] leading-[1.6]"}`}
                  >
                    {textoDaBolha(mensagem.content)}
                  </div>}
                </>
              ) : (
                <motion.div
                  initial={reduzirMovimento ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduzirMovimento ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="group/resposta min-w-0"
                >
                  <RotuloPensou segundos={segundosPensando(mensagens, indice)} />
                  <AtlasMessageText
                    content={mensagem.content}
                    className={`${ESTILO_DA_RESPOSTA} ${lateral ? "text-[13.5px] leading-[1.65]" : "text-[14.5px] leading-[1.75]"}`}
                  />
                  {renderAcoes(mensagem)}
                  {mensagem.product_data?.memoria_atualizada && (
                    <p className="mt-2 text-[11.5px] text-[#9A9A9A]">Memória atualizada</p>
                  )}
                  <div className="mt-2.5 flex items-center gap-1 text-[12px] text-[#9A9A9A]">
                    <time dateTime={mensagem.created_at} className="mr-1 tabular-nums">
                      {quandoFoi(mensagem.created_at)}
                    </time>
                    <BotaoDaResposta
                      rotulo={copiadoId === mensagem.id ? "Copiado" : "Copiar resposta"}
                      onClick={() => void copiar(mensagem)}
                    >
                      {copiadoId === mensagem.id ? (
                        <Check className="h-3.5 w-3.5 text-[#16A34A]" strokeWidth={2} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
                      )}
                    </BotaoDaResposta>
                    <BotaoDaResposta rotulo="Gostei da resposta">
                      <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.7} />
                    </BotaoDaResposta>
                    <BotaoDaResposta rotulo="Não gostei da resposta">
                      <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.7} />
                    </BotaoDaResposta>
                  </div>
                </motion.div>
              )}
            </article>
            {construcao && construcao.depoisDe === indice + 1 && (
              <article key={construcao.id}>
                <AtlasConstrucaoDaLoja id={construcao.id} pedido={construcao.pedido} />
              </article>
            )}
            </Fragment>
          ))}

          {enviando && respostaAoVivo?.texto && (
            <article className="block min-w-0">
              <RotuloPensou segundos={null} expressao="atento" />
              <AtlasMessageText
                content={respostaAoVivo.texto}
                className={`${ESTILO_DA_RESPOSTA} ${lateral ? "text-[13.5px] leading-[1.65]" : "text-[14.5px] leading-[1.75]"}`}
              />
            </article>
          )}

          {(enviando || carregandoConversa) && !(respostaAoVivo?.texto && !respostaAoVivo.ferramenta) && (
            <div className="flex items-center gap-1.5 text-[13.5px] text-[#8A8A8A]">
              {/* Com a resposta já na tela, os olhos estão em cima dela. */}
              {!respostaAoVivo?.texto && <OlhosDaConversa expressao="pensando" />}
              <AtlasThinkingText text={carregandoConversa ? "Carregando conversa..." : respostaAoVivo?.ferramenta ?? "Pensando..."} />
            </div>
          )}

          {erro && !enviando && (
            <p className="rounded-[10px] border border-rose-200/70 bg-rose-50/70 px-3 py-2 text-[12.5px] text-rose-700" role="alert">
              {erro}
            </p>
          )}

          <div ref={fimDaListaRef} />
        </div>
      </div>

      {/* Composer seguindo a referência do Work, adaptado para a paleta clara da Velo. */}
      <div className="shrink-0 px-3 pb-3 sm:px-6 sm:pb-5">
        <form
          data-atlas-composer
          onSubmit={submeter}
          {...fotos.eventos}
          className={`rounded-[28px] border ${fotos.arrastando ? "border-[#2563EB]" : "border-black/[0.08]"} bg-white px-4 pb-[7px] pt-3.5 shadow-[0_8px_28px_-18px_rgba(0,0,0,0.28)] transition-[border-color,box-shadow] focus-within:border-black/[0.14] focus-within:shadow-[0_10px_32px_-18px_rgba(0,0,0,0.3)] ${lateral ? "" : "mx-auto w-full max-w-[768px]"}`}
        >
          <PreviasDasFotos fotos={fotos.fotos} aoRemover={fotos.remover} className="mb-3" />
          <textarea
            ref={campoRef}
            value={texto}
            rows={1}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              // Enter envia; Shift+Enter quebra a linha.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submeter(e);
              }
            }}
            placeholder={enviando ? "O Tilo está respondendo…" : "Trabalhe com o Tilo"}
            aria-label="Mensagem para o Tilo"
            autoComplete="off"
            className="block max-h-[160px] min-h-[28px] w-full resize-none border-0 bg-transparent px-0 text-[16px] leading-[1.5] text-[#1F1F1F] outline-none placeholder:text-[#6B6B6B]"
          />
          <div ref={barraRef} className="relative -mx-2 mt-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <BotaoDaBarra
                rotulo="Por onde começar"
                ativo={menuAberto === "iniciar"}
                onClick={() => setMenuAberto((m) => (m === "iniciar" ? null : "iniciar"))}
              >
                <Plus className="h-[21px] w-[21px]" strokeWidth={1.7} />
              </BotaoDaBarra>
              <BotaoDeFoto
                aoEscolher={fotos.adicionar}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#3F3F46] transition-colors hover:bg-black/[0.06] hover:text-[#1F1F1F]"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menuAberto === "criar"}
                  onClick={() => setMenuAberto((atual) => (atual === "criar" ? null : "criar"))}
                  className="flex h-9 items-center gap-1.5 rounded-full px-2 text-[14px] text-[#18181B] transition-colors hover:bg-black/[0.05]"
                >
                  <RostoDoTilo largura={26} className="-mr-0.5 text-[#2563EB]" />
                  <span className="font-medium">Tilo</span>
                  <span className="text-[#8A8A8A]">Criar</span>
                  <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-[#8A8A8A]" strokeWidth={2} />
                </button>
                {menuAberto === "criar" && (
                  <div
                    role="menu"
                    className="absolute bottom-full right-0 z-20 mb-2 w-[220px] rounded-[14px] border border-[#E4E4E7] bg-white p-1 shadow-[0_10px_30px_rgba(17,17,20,0.1)]"
                  >
                    {TILO_CREATE_ACTIONS.map((acao) => (
                      <button
                        key={acao.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuAberto(null);
                          navigate(acao.rota);
                        }}
                        className="flex h-9 w-full items-center rounded-[10px] px-2.5 text-left text-[14px] text-[#18181B] transition-colors hover:bg-[#F4F4F5] focus-visible:bg-[#F4F4F5] focus-visible:outline-none"
                      >
                        {acao.rotulo}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {lateral && (
                <BotaoDaBarra
                  rotulo="Mais opções"
                  ativo={menuAberto === "mais"}
                  onClick={() => setMenuAberto((m) => (m === "mais" ? null : "mais"))}
                >
                  <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.7} />
                </BotaoDaBarra>
              )}
              {ditadoDisponivel && (
                <BotaoDaBarra
                  rotulo={ouvindo ? "Parar de ouvir" : "Falar em vez de digitar"}
                  ativo={ouvindo}
                  onClick={alternarDitado}
                >
                  <Mic className={`h-[17px] w-[17px] ${ouvindo ? "text-rose-600" : ""}`} strokeWidth={1.7} />
                  {ouvindo && <span aria-hidden className="absolute right-1 top-1 h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />}
                </BotaoDaBarra>
              )}
              <button
                type={enviando ? "button" : "submit"}
                onClick={enviando ? pararResposta : undefined}
                disabled={!enviando && !podeMandar}
                className="ml-0.5 grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-[#2563EB] text-white transition-[background-color,transform] hover:bg-[#3478F6] active:scale-95 disabled:cursor-default disabled:bg-[#2563EB] disabled:text-white"
                aria-label={enviando ? "Parar resposta" : "Enviar"}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={enviando ? "loading" : podeMandar ? "send" : "voice"}
                    initial={reduzirMovimento ? false : { opacity: 0, scale: 0.78, y: 2 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={reduzirMovimento ? undefined : { opacity: 0, scale: 0.82, y: -2 }}
                    transition={{ duration: reduzirMovimento ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="grid h-5 w-5 place-items-center"
                  >
                    {enviando ? (
                      <span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-current" />
                    ) : podeMandar ? (
                      <ArrowUp className="h-[20px] w-[20px]" strokeWidth={1.7} aria-hidden="true" />
                    ) : (
                      <svg aria-hidden="true" viewBox="0 0 20 20" className="h-[19px] w-[19px]" fill="none">
                        <path d="M4 10v.2M7 7.2v5.6M10 4.8v10.4M13 7v6M16 8.6v2.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                      </svg>
                    )}
                  </motion.span>
                </AnimatePresence>
              </button>
            </div>

            {(menuAberto === "iniciar" || menuAberto === "mais") && (
              <div
                role="menu"
                className={`absolute bottom-full z-10 mb-2 w-[260px] rounded-[12px] border border-black/[0.08] bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(16,24,40,0.18)] ${menuAberto === "iniciar" ? "left-2" : "right-2"}`}
              >
                {menuAberto === "iniciar" ? (
                  <>
                    <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-medium text-[#8A8A8A]">Por onde começar</p>
                    {COMECOS.filter((c) => ehAdmin || !("soAdmin" in c)).map((c) => (
                      <ItemDoMenu key={c.rotulo} onClick={() => preencher(c.texto)}>
                        {c.rotulo}
                      </ItemDoMenu>
                    ))}
                  </>
                ) : (
                  <>
                    <ItemDoMenu
                      onClick={() => {
                        setMenuAberto(null);
                        novaConversa();
                      }}
                    >
                      Nova conversa
                    </ItemDoMenu>
                    <ItemDoMenu
                      onClick={() => {
                        setMenuAberto(null);
                        void copiarConversa();
                      }}
                    >
                      Copiar a conversa
                    </ItemDoMenu>
                    <ItemDoMenu
                      onClick={() => {
                        setMenuAberto(null);
                        setMemoriaAberta(true);
                      }}
                    >
                      Memória do Tilo
                    </ItemDoMenu>
                    <ItemDoMenu
                      onClick={() => {
                        setMenuAberto(null);
                        navigate(threadId ? `/dashboard/atlas/${threadId}` : "/dashboard/atlas");
                      }}
                    >
                      Abrir em tela cheia
                    </ItemDoMenu>
                  </>
                )}
              </div>
            )}
          </div>
        </form>

        {/* Saldo do dia. Só aparece quando existe teto e já sabemos o número —
            avisar "restam N" antes da primeira resposta seria ruído. */}
        {quota && quota.limite !== null && quota.restantes !== null && (
          <p
            className={`mt-2 text-center text-[11px] ${quota.restantes === 0 ? "text-rose-600" : "text-[#8A8A8A]"}`}
            aria-live="polite"
          >
            {quota.restantes === 0
              ? "Você usou todas as mensagens de hoje."
              : `Restam ${quota.restantes} de ${quota.limite} mensagens hoje.`}
            {quota.plano === "gratis" && (
              <button
                type="button"
                onClick={() => upgradeModal.open({ origin: "atlas_quota" })}
                className="ml-1 font-medium text-[#2563EB] hover:underline"
              >
                Ver planos
              </button>
            )}
          </p>
        )}
      </div>
        </motion.aside>
      )}

      <VideoTutorialModal
        key="atlas-video-tutorial"
        open={tutorialAberto}
        onClose={() => setTutorialAberto(false)}
        title={TUTORIAL_CONTA_VENDEDOR.title}
        description={TUTORIAL_CONTA_VENDEDOR.description}
        src={TUTORIAL_CONTA_VENDEDOR.src}
        aspectPadding={TUTORIAL_CONTA_VENDEDOR.aspectPadding}
      />
      <MemoriaDoTilo key="memoria-do-tilo" aberto={memoriaAberta} onFechar={() => setMemoriaAberta(false)} userId={user?.id} />
    </AnimatePresence>
  );
};

export default AtlasDockPanel;
