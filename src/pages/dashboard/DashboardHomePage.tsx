import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpRight, ChevronDown, PlayCircle } from "lucide-react";
import {
  ArrowUp02Icon,
  Files01Icon,
  Mic01Icon,
  PackageIcon,
  PlusSignIcon,
} from "hugeicons-react";
import agenteCubo from "@/assets/agentes/cubo.png";
import agenteEstrela from "@/assets/agentes/estrela.png";
import agenteLua from "@/assets/agentes/lua.png";
import agenteSino from "@/assets/agentes/sino.png";
import { useProfile } from "@/lib/profileContext";
import { formatarContagem, useFimDoTeste } from "@/lib/prazoDoTeste";
import { OFERTA_BOAS_VINDAS, fimDaOferta, ofertaValendo } from "@/lib/ofertaBoasVindas";
import { useContaSandbox } from "@/lib/contaSandbox";
import { usePlan } from "@/hooks/usePlan";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { useQuery } from "@tanstack/react-query";
import { useAtlasChat } from "@/contexts/AtlasChatContext";
import { useAuth } from "@/contexts/AuthContext";
import AtlasHistoryMenu from "@/components/dashboard/AtlasHistoryMenu";
import AtlasAvatarIcon from "@/components/dashboard/AtlasAvatarIcon";
import AtlasMascote from "@/components/dashboard/AtlasMascote";
import { ENTRADA_POS_ONBOARDING, hasPlayedDashboardIntro, markDashboardIntroAsPlayed } from "@/lib/dashboardIntro";
import { ONBOARDING_COMPLETED_EVENT, shouldShowOnboarding } from "@/components/onboarding/OnboardingModal";
import { veloToast } from "@/components/ui/velo-toast";
import { supabase } from "@/integrations/supabase/client";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import MobileInicioVitrine from "@/components/dashboard/MobileInicioVitrine";
import VideoTutorialModal from "@/components/dashboard/VideoTutorialModal";
import { Button } from "@/components/ui/button";
import { TILO_CREATE_ACTIONS } from "@/lib/tiloCreateActions";
import { TiloIntegracoes } from "@/components/dashboard/TiloBandeja";

import { useIsMobile } from "@/hooks/use-mobile";
import { veioPeloNovoChat } from "@/lib/entradaNoPainel";
import { temIdeiaDaLanding } from "@/lib/ideiaDaLanding";

type AtlasMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  product_data?: AtlasMessageData | null;
};

type AtlasNavigationAction = {
  type: "navigation";
  label: string;
  route: string;
  /** "primary" usa o Botão Pilot (fundo escuro sólido). */
  variant?: "primary";
  reason?: string;
};

type AtlasProductCardAction = {
  type: "product_card";
  product_id: string;
  reason?: string;
  product?: {
    id?: string;
    title?: string;
    image_url?: string | null;
    margin_percent?: number | null;
    suggested_price?: number | null;
    route?: string;
  };
};

type AtlasQuickReplyAction = {
  type: "quick_reply";
  label: string;
  message: string;
};

type AtlasConnectMlAction = {
  type: "connect_ml";
  label: string;
};

type AtlasAction =
  | AtlasNavigationAction
  | AtlasProductCardAction
  | AtlasQuickReplyAction
  | AtlasConnectMlAction;

type AtlasMessageData = {
  actions?: AtlasAction[];
};

type OnboardingStatus = {
  mlConnected: boolean;
  hasPublication: boolean;
};

// Início desktop com as medidas da referência (Base44), em px fixos.
const PAGE_BG = "#FFFFFF";

const HOME_CSS = `
.velo-home-btn { transition: background-color 150ms ease-out, border-color 150ms ease-out; }
.velo-home-btn:hover:not(:disabled) { background-color: #F4F4F5; }
.velo-home-atlas .velo-home-btn:hover:not(:disabled) { background-color: #F4F4F5; }
.velo-home-menu-item { transition: background-color 120ms ease-out; }
.velo-home-menu-item:hover, .velo-home-menu-item:focus-visible { background-color: #F4F4F5; outline: none; }
.velo-home-enviar { transition: background-color 150ms ease-out, transform 150ms ease-out; }
.velo-home-enviar:hover:not(:disabled) { filter: brightness(0.95); }
.velo-home-enviar:active:not(:disabled) { transform: scale(0.95); }
.velo-home-fechar { transition: background-color 150ms ease-out; }
.velo-home-fechar:hover { background-color: #EDEDEF; }
.velo-home-aba { transition: color 150ms ease-out; }
.velo-home-bandeja { transition: background-color 150ms ease-out, color 150ms ease-out; }
.velo-home-bandeja:hover { background-color: #EDEDEF; color: #18181B; }
.velo-home-bandeja:focus-visible, .velo-home-card:focus-visible { outline: none; box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4px rgba(37,99,235,0.4); }
.velo-home-card { transition: background-color 180ms ease-out; }
.velo-home-card:hover { background-color: #EDEDEF; }
.velo-home-card .velo-home-testar { transition: background-color 150ms ease-out, border-color 150ms ease-out; }
.velo-home-card:hover .velo-home-testar { background-color: #FFFFFF; border-color: #D4D4D8; }
.velo-home-oferta { transition: filter 150ms ease-out; }
.velo-home-oferta:hover { filter: brightness(0.92); }
.velo-home-oferta:focus-visible { outline: none; box-shadow: 0 0 0 2px #DBEAFE, 0 0 0 4px rgba(30,58,138,0.55) !important; }
.velo-home-aba:hover { color: #18181B; }
.velo-home-atlas .velo-home-atlas-conversas span.font-bold { font-weight: 500 !important; }
.velo-home-atlas button { box-shadow: none; }
.velo-home-atlas button:focus-visible { outline: none; box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4px rgba(37,99,235,0.4); }
.velo-home-aba:focus-visible { outline: none; box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4px rgba(37,99,235,0.4); }
@media (prefers-reduced-motion: reduce) {
  .velo-home-btn, .velo-home-menu-item, .velo-home-enviar, .velo-home-fechar, .velo-home-aba, .velo-home-bandeja, .velo-home-card { transition: none; }
}
`;

const CHAT_SUGGESTIONS = [
  "Crie um anúncio de produto",
  "Ajude-me a encontrar produtos",
  "Ajude-me a começar",
  "Gere imagens para um produto",
  "Escreva uma descrição de produto",
  "Ajude-me a encontrar uma ideia de negócio",
];
const CHAT_PROMPT_SUGGESTIONS = [
  "Ajude-me a começar",
  "Encontre produtos vencedores",
  "Crie um anúncio para meu produto",
  "Gere imagens para meu produto",
  "Escreva uma descrição persuasiva",
  "Me dê uma ideia de negócio",
];

// Selos dos cards de baixo da home: os PNGs soltos (mascotes e logos com fundo
// transparente), lado a lado, sem moldura e sem sobrepor; pequenos (28px), como
// os ícones da referência.
type SeloDoCard = { src: string; tipo: "agente" | "logo" };
const SelosDoCard = ({ selos }: { selos: readonly SeloDoCard[] }) => (
  <span aria-hidden="true" className="flex min-w-0 items-center gap-1.5">
    {selos.map((selo) => (
      <img
        key={selo.src}
        src={selo.src}
        alt=""
        draggable={false}
        className={`block shrink-0 select-none object-contain ${selo.tipo === "agente" ? "h-7 w-7" : "h-[22px] w-8"}`}
      />
    ))}
  </span>
);

// Ditado pelo navegador (Chrome, Edge, Safari). Onde não existe, o microfone não aparece.
type Reconhecimento = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((evento: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
type ConstrutorDeReconhecimento = new () => Reconhecimento;
const construtorDeDitado = (): ConstrutorDeReconhecimento | null => {
  if (typeof window === "undefined") return null;
  const janela = window as unknown as {
    SpeechRecognition?: ConstrutorDeReconhecimento;
    webkitSpeechRecognition?: ConstrutorDeReconhecimento;
  };
  return janela.SpeechRecognition ?? janela.webkitSpeechRecognition ?? null;
};

const TUTORIAL_INICIO = {
  src: "https://player.vimeo.com/video/1226153949?badge=0&autopause=0&player_id=0&app_id=58479",
  aspectPadding: "62.5%",
  title: "Tutorial de início",
  description: "Veja como dar os primeiros passos na Velo.",
} as const;

// Entrada curta e coordenada: um movimento discreto no título, seguido pela caixa
// do Tilo e pelos atalhos em intervalos pequenos.
const INTRO = {
  travelEase: [0.22, 1, 0.36, 1] as const,
  revealEase: [0.22, 1, 0.36, 1] as const,
  titleFade: 0.42,
  titleTravelDelay: 0,
  titleTravel: 0.48,
  revealDuration: 0.46,
  chatDelay: 0.12,
  promoDelay: 0.08,
  bandDuration: 0.46,
  bandDelays: [0.24, 0.34, 0.44],
};

const AssistantAvatar = () => (
  <AtlasAvatarIcon style={{ display: "block", width: "100%", height: "100%" }} />
);

const AnimatedPromptText = ({
  text,
  reduceMotion,
}: {
  text: string;
  reduceMotion: boolean;
}) => {
  const containerVariants = reduceMotion
    ? {
        hidden: { opacity: 0 },
        visible: { opacity: 1 },
      }
    : {
        hidden: {
          opacity: 1,
          transition: { staggerChildren: 0.008, staggerDirection: -1 },
        },
        visible: {
          opacity: 1,
          transition: { staggerChildren: 0.012 },
        },
      };
  const letterVariants = reduceMotion
    ? {
        hidden: { opacity: 0 },
        visible: { opacity: 1 },
      }
    : {
        hidden: { opacity: 0, filter: "blur(5px)" },
        visible: { opacity: 1, filter: "blur(0px)" },
      };

  return (
    <motion.span
      aria-hidden="true"
      initial="hidden"
      animate="visible"
      exit="hidden"
      variants={containerVariants}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        color: "#A3A3A3",
        fontSize: 15,
        fontWeight: 400,
        lineHeight: 1,
        overflow: "hidden",
        pointerEvents: "none",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        willChange: "opacity, filter",
      }}
    >
      {Array.from(text).map((letter, index) => (
        <motion.span
          key={`${text}-${index}`}
          variants={letterVariants}
          transition={{
            duration: reduceMotion ? 0.14 : 0.22,
            ease: [0.22, 1, 0.36, 1],
          }}
          style={{ display: "inline-block", whiteSpace: letter === " " ? "pre" : "normal" }}
        >
          {letter}
        </motion.span>
      ))}
    </motion.span>
  );
};

const isAtlasAction = (action: unknown): action is AtlasAction => {
  if (!action || typeof action !== "object") return false;
  const candidate = action as Record<string, unknown>;
  if (candidate.type === "navigation") {
    return typeof candidate.label === "string" && typeof candidate.route === "string";
  }
  if (candidate.type === "product_card") {
    return typeof candidate.product_id === "string";
  }
  if (candidate.type === "quick_reply") {
    return typeof candidate.label === "string" && typeof candidate.message === "string";
  }
  if (candidate.type === "connect_ml") {
    return typeof candidate.label === "string";
  }
  return false;
};

const normalizeAtlasActions = (value: unknown): AtlasAction[] => {
  if (!Array.isArray(value)) return [];
  return value.filter(isAtlasAction).slice(0, 12);
};

const MOSTRAR_VER_TUTORIAL = false;

const DashboardHomePage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    enviar: enviarParaAtlas,
    enviando: atlasEnviando,
    pararResposta,
    mensagens: chatMessages,
    threadId,
    abrirConversa,
    aoApagarConversa,
    abrir: abrirAtlas,
    mostrarVitrineNoChat,
  } = useAtlasChat();
  const reduceMotion = useReducedMotion();
  const introDecisionMade = useRef<string | null>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const welcomeChatRef = useRef<HTMLDivElement>(null);
  const historyMenuRef = useRef<HTMLDivElement>(null);
  const suggestionListRef = useRef<HTMLDivElement>(null);
  const conversationScrollRef = useRef<HTMLDivElement>(null);
  // "waiting": o onboarding está na frente da home. A intro fica guardada para
  // tocar quando ele fecha — antes ela rodava escondida atrás do modal e a pessoa
  // caía numa tela já parada.
  const [introState, setIntroState] = useState<"pending" | "waiting" | "play" | "done">("pending");
  const [chatActive, setChatActive] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [menuCriarAberto, setMenuCriarAberto] = useState(false);
  const menuCriarRef = useRef<HTMLDivElement>(null);
  const { nomeCurto } = useProfile();
  const primeiroNome = (() => {
    const primeiro = (nomeCurto ?? "").trim().split(" ")[0] ?? "";
    return /^usu[aá]rio$/i.test(primeiro) ? "" : primeiro;
  })();

  // Banner do topo: contagem real do período de teste (só para quem está em teste).
  // Com a oferta de boas-vindas valendo (conta com menos de 48h, sem plano pago),
  // o banner mostra a oferta e o contador dela; senão, o prazo do teste.
  const upgradeModal = useUpgradeModal();
  const fimDoTeste = useFimDoTeste();
  const { plan: planoAtual } = usePlan();
  const [agora, setAgora] = useState(() => Date.now());
  // Na conta Sandbox a oferta aparece em prévia, para o dono ver como fica.
  const previaDaOferta = useContaSandbox();
  const comOferta = ofertaValendo({
    contaCriadaEm: user?.created_at,
    jaPagou: planoAtual !== "gratis" && !fimDoTeste,
    agora,
    previa: previaDaOferta,
  });
  const fimDoBanner = comOferta ? fimDaOferta(user?.created_at, previaDaOferta) : fimDoTeste ? new Date(fimDoTeste).getTime() : null;
  const restanteDoBanner = fimDoBanner ? fimDoBanner - agora : 0;
  const mostrarBanner = restanteDoBanner > 0;
  useEffect(() => {
    if (!fimDoBanner) return;
    setAgora(Date.now());
    const timer = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [fimDoBanner]);

  // Menu "Criar": fecha ao clicar fora ou com Escape.
  useEffect(() => {
    if (!menuCriarAberto) return;
    const aoClicarFora = (event: PointerEvent) => {
      if (event.target instanceof Node && menuCriarRef.current?.contains(event.target)) return;
      setMenuCriarAberto(false);
    };
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuCriarAberto(false);
    };
    window.addEventListener("pointerdown", aoClicarFora);
    window.addEventListener("keydown", aoTeclar);
    return () => {
      window.removeEventListener("pointerdown", aoClicarFora);
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [menuCriarAberto]);

  /**
   * Existe conversa anterior para mostrar no histórico?
   *
   * A contagem é de mensagens, não de threads, de propósito: abrir o chat em
   * tela cheia cria uma thread vazia, e uma lista só de "Nova conversa" não é
   * histórico nenhum. Se a pessoa já escreveu alguma coisa, aí sim tem o que
   * reabrir. Só consulta quando o chat abre — antes disso o botão nem existe.
   */
  const { data: temHistorico = false } = useQuery({
    queryKey: ["atlas-tem-historico", user?.id],
    enabled: Boolean(user?.id) && chatActive,
    staleTime: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("atlas_messages")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user!.id);
      if (error) throw new Error(error.message);
      return (count ?? 0) > 0;
    },
  });
  const [conectandoMl, setConectandoMl] = useState(false);
  
  const [onboardingStatus, setOnboardingStatus] = useState<OnboardingStatus | null>(null);
  // Inicia o OAuth do Mercado Livre a partir do próprio chat. O helper só
  // redireciona para auth.mercadolivre.com, então uma resposta adulterada da
  // função não consegue mandar o usuário para outro domínio.
  const conectarMercadoLivre = async () => {
    if (conectandoMl) return;
    setConectandoMl(true);
    try {
      // Nova aba: o guia do Tilo continua aberto enquanto o usuário conecta.
      await startMercadoLivreOAuth({ novaAba: true });
      setConectandoMl(false);
    } catch (erro) {
      setConectandoMl(false);
      veloToast.error(erro instanceof Error ? erro.message : "Não foi possível abrir a conexão com o Mercado Livre");
    }
  };

  const [hoveredSuggestion, setHoveredSuggestion] = useState<string | null>(null);
  const ditadoDisponivel = useState(() => construtorDeDitado() !== null)[0];
  const [ouvindo, setOuvindo] = useState(false);
  const ditadoRef = useRef<Reconhecimento | null>(null);
  const alternarDitado = () => {
    if (ouvindo) {
      ditadoRef.current?.stop();
      return;
    }
    const Construtor = construtorDeDitado();
    if (!Construtor) return;
    const ditado = new Construtor();
    ditado.lang = "pt-BR";
    ditado.interimResults = false;
    ditado.continuous = false;
    ditado.onresult = (evento) => {
      const fala = Array.from(evento.results)
        .map((resultado) => resultado[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (fala) setChatInput((atual) => (atual.trim() ? `${atual.trim()} ${fala}` : fala));
    };
    ditado.onend = () => setOuvindo(false);
    ditado.onerror = () => setOuvindo(false);
    ditadoRef.current = ditado;
    setChatActive(true);
    setOuvindo(true);
    try {
      ditado.start();
    } catch {
      setOuvindo(false);
    }
  };
  useEffect(() => () => ditadoRef.current?.stop(), []);
  const [promptSuggestionIndex, setPromptSuggestionIndex] = useState(0);

  useLayoutEffect(() => {
    const userId = user?.id;
    if (!userId || introDecisionMade.current === userId) return;

    // Decidido uma vez por montagem/usuário: navegar dentro do app e voltar para a
    // home não repete a introdução, mas recarregar o site ou reentrar na conta sim.
    introDecisionMade.current = userId;

    if (user && shouldShowOnboarding(user)) {
      setIntroState("waiting");
      return;
    }

    const shouldPlay = !reduceMotion && !hasPlayedDashboardIntro(userId);
    if (shouldPlay) markDashboardIntroAsPlayed(userId);

    setIntroState(shouldPlay ? "play" : "done");
  }, [reduceMotion, user]);

  useEffect(() => {
    if (introState !== "waiting" || !user?.id) return;
    const userId = user.id;
    let timer: number | undefined;
    const aoConcluirOnboarding = () => {
      // Espera o modal começar a desbotar para a home entrar por baixo dele.
      timer = window.setTimeout(() => {
        markDashboardIntroAsPlayed(userId);
        setIntroState(reduceMotion ? "done" : "play");
      }, reduceMotion ? 0 : ENTRADA_POS_ONBOARDING.homeStart * 1000);
    };
    window.addEventListener(ONBOARDING_COMPLETED_EVENT, aoConcluirOnboarding);
    return () => {
      window.removeEventListener(ONBOARDING_COMPLETED_EVENT, aoConcluirOnboarding);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [introState, reduceMotion, user?.id]);

  // Foca a caixa da home só ao abri-la. Depois que a conversa aparece, quem
  // recupera o foco ao fim de cada resposta é o campo visível do AtlasDockPanel;
  // reagir a chatMessages.length aqui devolvia o foco ao input escondido atrás
  // do painel e a pessoa digitava sem as letras entrarem na conversa.
  useEffect(() => {
    if (!chatActive) return;

    const focusTimer = window.setTimeout(() => chatInputRef.current?.focus(), reduceMotion ? 0 : 180);
    return () => window.clearTimeout(focusTimer);
  }, [chatActive, reduceMotion]);

  useEffect(() => {
    if (!chatActive) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && chatMessages.length === 0) {
        setChatActive(false);
        setChatInput("");
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [chatActive, chatMessages.length]);

  useEffect(() => {
    if (!chatActive || chatMessages.length > 0) return;

    const closeWelcomeChat = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        welcomeChatRef.current?.contains(target) ||
        historyMenuRef.current?.contains(target) ||
        suggestionListRef.current?.contains(target)
      ) return;

      setChatActive(false);
      setChatInput("");
      setHoveredSuggestion(null);
      chatInputRef.current?.blur();
    };

    window.addEventListener("pointerdown", closeWelcomeChat);
    return () => window.removeEventListener("pointerdown", closeWelcomeChat);
  }, [chatActive, chatMessages.length]);

  useEffect(() => {
    if (chatActive || chatInput.trim()) return;

    const suggestionTimer = window.setInterval(() => {
      setPromptSuggestionIndex((current) => (current + 1) % CHAT_PROMPT_SUGGESTIONS.length);
    }, 2600);

    return () => window.clearInterval(suggestionTimer);
  }, [chatActive, chatInput]);

  useEffect(() => {
    if (!user?.id) {
      setOnboardingStatus(null);
      return;
    }

    let cancelled = false;

    const loadOnboardingStatus = async () => {
      const [integrationResult, publicationsResult] = await Promise.all([
        supabase
          .from("user_integrations")
          .select("id,access_token")
          .eq("user_id", user.id)
          .eq("platform", "mercadolivre")
          .limit(1)
          .maybeSingle(),
        supabase
          .from("user_publications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),
      ]);

      if (cancelled) return;

      if (integrationResult.error || publicationsResult.error) {
        setOnboardingStatus(null);
        return;
      }

      setOnboardingStatus({
        mlConnected: Boolean(integrationResult.data?.access_token),
        hasPublication: (publicationsResult.count ?? 0) > 0,
      });
    };

    void loadOnboardingStatus();

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    const scrollArea = conversationScrollRef.current;
    if (!scrollArea) return;
    if (scrollArea.scrollHeight <= scrollArea.clientHeight) return;

    scrollArea.scrollTo({
      top: scrollArea.scrollHeight,
      behavior: "auto",
    });
  }, [chatMessages.length]);

  const playIntro = introState === "play";
  const introTitleOffset = 10;
  const revealProps = (delay: number, distance = 12) => playIntro
    ? {
        initial: { opacity: 0, y: Math.min(distance, 8) },
        animate: { opacity: 1, y: 0 },
        transition: { delay, duration: INTRO.revealDuration, ease: INTRO.revealEase },
      }
    : {
        // Sem introdução não há blur a desfazer — evita criar camada de composição à toa.
        initial: false as const,
        animate: { opacity: 1, y: 0 },
      };

  const go = (path: string) => () => navigate(path);
  // Cards "Veja o que a Velo pode fazer": agentes e Mercado Livre. O do meio segue o
  // status real da conexão (onboardingStatus); nada de número inventado.
  const mlConectado = Boolean(onboardingStatus?.mlConnected);
  const cardsDaHome = [
    {
      id: "agentes",
      titulo: "Conheça os agentes",
      texto: "Eles criam, editam e publicam o site da sua loja.",
      botao: "Conhecer",
      selos: [
        { src: agenteCubo, tipo: "agente" },
        { src: agenteLua, tipo: "agente" },
        { src: agenteSino, tipo: "agente" },
      ],
      acao: () => navigate("/dashboard/projetos"),
    },
    mlConectado
      ? {
          id: "mercadolivre",
          titulo: "Anúncios no Mercado Livre",
          texto: "Veja o que está no ar e os pedidos que chegaram.",
          botao: "Ver",
          selos: [
            { src: "/brand/mercado-livre-transparente.png", tipo: "logo" },
            { src: "/logo.png", tipo: "logo" },
          ],
          acao: () => navigate("/dashboard/publicacoes"),
        }
      : {
          id: "mercadolivre",
          titulo: "Conecte o Mercado Livre",
          texto: "Publique seus produtos e receba os pedidos na Velo.",
          botao: conectandoMl ? "Abrindo…" : "Conectar",
          selos: [
            { src: "/brand/mercado-livre-transparente.png", tipo: "logo" },
            { src: "/logo.png", tipo: "logo" },
          ],
          acao: () => void conectarMercadoLivre(),
        },
    {
      id: "anuncio",
      titulo: "Crie um anúncio com o Tilo",
      texto: "Título, descrição e ficha técnica prontos para publicar.",
      botao: "Testar",
      selos: [
        { src: agenteEstrela, tipo: "agente" },
        { src: "/brand/mercado-livre-transparente.png", tipo: "logo" },
      ],
      acao: () => void enviarParaAtlas("Crie um anúncio de produto para o Mercado Livre"),
    },
  ] satisfies { id: string; titulo: string; texto: string; botao: string; selos: SeloDoCard[]; acao: () => void }[];

  // Toda a conversa (mensagens, ações, envio) vive no AtlasChatProvider e é
  // desenhada pelo AtlasDockPanel. Aqui sobrou só disparar a primeira mensagem.
  const enviarDaCaixa = () => {
    const texto = chatInput.trim();
    if (!texto || atlasEnviando) return;
    setChatInput("");
    void enviarParaAtlas(texto);
  };

  const handleChatSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chatActive) {
      setChatActive(true);
      return;
    }
    enviarDaCaixa();
  };

  // "Escolher produto": a frase dispara o roteiro de vender no ML do Tilo
  // (vendaNoMl.ts): "O que você quer vender?" → vitrine do tipo → anúncio pronto.
  const escolherProdutoComTilo = () => {
    void enviarParaAtlas("Quero escolher um produto para vender no Mercado Livre");
  };

  // "Produtos": o Tilo abre a conversa com a vitrine do perfil (a mesma do guia).
  const abrirVitrineDoTilo = () => {
    mostrarVitrineNoChat();
    abrirAtlas();
  };

  const podeEnviar = Boolean(chatInput.trim());

  if (introState === "pending" || introState === "waiting") {
    return (
      <main
        aria-hidden="true"
        className="shrink-0 -m-5 min-h-[calc(100%+2.5rem)] sm:-m-6 sm:min-h-[calc(100%+3rem)] lg:-m-7 lg:min-h-[calc(100%+3.5rem)]"
        style={{ background: PAGE_BG }}
      />
    );
  }

  // A conversa não vive mais aqui: ela é renderizada pelo AtlasDockPanel, que
  // fica no layout e por isso sobrevive à navegação. Esta página cuida só da
  // tela de boas-vindas e de disparar a primeira mensagem.

  return (
    <main
      className="relative flex shrink-0 flex-col -m-5 min-h-[calc(100%+2.5rem)] sm:-m-6 sm:min-h-[calc(100%+3rem)] lg:-m-7 lg:min-h-[calc(100%+3.5rem)]"
      style={{ background: PAGE_BG, color: "#18181B" }}
    >
      <style>{HOME_CSS}</style>

      {/* "Ver tutorial" escondido por enquanto (25/11/2026, a pedido do dono); o tutorial continua no código. */}
      {MOSTRAR_VER_TUTORIAL ? (
        <motion.div {...revealProps(INTRO.promoDelay, -6)} className="absolute right-5 top-4 z-40">
          <Button
            type="button"
            variant="outline"
            onClick={() => setTutorialOpen(true)}
            aria-label="Ver tutorial de início"
            className="h-9 gap-2 rounded-[8px] border-[#E4E4E7] bg-white px-3 text-[13px] font-medium text-[#18181B] shadow-none hover:bg-[#F4F4F5]"
          >
            <PlayCircle aria-hidden="true" className="h-4 w-4" />
            Ver tutorial
          </Button>
        </motion.div>
      ) : null}

      {/* Banner do topo (medidas da referência: 780 × 62, a 35px do topo): a oferta
          de boas-vindas ou o prazo real do teste. Sem nenhum dos dois, não aparece. */}
      {mostrarBanner && (
        <motion.div {...revealProps(INTRO.promoDelay, -8)} className="flex justify-center px-[150px] pt-[35px]">
          <div
            role="status"
            aria-label={comOferta ? "Oferta de boas-vindas" : "Prazo do período de teste"}
            className="flex h-[62px] w-full max-w-[780px] items-center justify-between gap-6 rounded-[6px] px-6"
            style={{ background: "#DBEAFE", color: "#1E3A8A" }}
          >
            <div className="flex min-w-0 items-center gap-6">
              <span className="truncate text-[16px] font-semibold tracking-[-0.01em]">
                {comOferta ? "Oferta de boas-vindas por tempo limitado" : "Seu período de teste termina em"}
              </span>
              <span className="shrink-0 text-[26px] font-bold tabular-nums tracking-[-0.02em]">
                {formatarContagem(restanteDoBanner)}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                comOferta
                  ? upgradeModal.open({ origin: "inicio-banner-oferta", ciclo: "annual" })
                  : upgradeModal.open({ origin: "inicio-banner-teste" })
              }
              className="velo-home-oferta flex h-[30px] shrink-0 items-center gap-2 rounded-[6px] px-3 text-[14px] font-medium"
              style={{ background: "#2563EB", color: "#FFFFFF", boxShadow: "none" }}
            >
              {comOferta ? `${OFERTA_BOAS_VINDAS.percentOff}% de desconto em planos anuais` : "Ver planos"}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </motion.div>
      )}

      {/* Medidas da referência: título de 48px, caixa de 720 × 128 a 104px dele (58px da referência + espaço do mascote) e
          o card de próximo passo 40px abaixo. Bloco um pouco abaixo do centro. */}
      <div className="flex flex-1 flex-col items-center justify-center px-6 pb-12 pt-28">
        <motion.h1
          initial={playIntro ? { opacity: 0, y: introTitleOffset, scale: 0.985 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={playIntro
            ? {
                opacity: { duration: INTRO.titleFade, ease: "easeOut" },
                scale: { duration: INTRO.titleFade, ease: INTRO.travelEase },
                y: { delay: INTRO.titleTravelDelay, duration: INTRO.titleTravel, ease: INTRO.travelEase },
              }
            : { duration: 0 }}
          className="m-0 text-center"
          style={{ fontSize: 48, fontWeight: 600, lineHeight: 1.08, letterSpacing: "-0.035em", color: "#18181B" }}
        >
          <span className="block">
            {primeiroNome ? `Olá ${primeiroNome}` : "Olá"}
            <span style={{ color: "#2563EB" }}>.</span>
          </span>
          <span className="block">Por onde você quer começar?</span>
        </motion.h1>

        <div className="relative mt-[104px] w-full max-w-[720px]">
          {/* Mascote da Velo espiando por cima da borda da caixa, à esquerda, com as
              mãos na borda. Fica acima da caixa (z 33) para os dedos passarem dela;
              com z 31 a borda da caixa cortava as patas (corrigido em 02/12/2026). */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-[33] h-0">
            <AtlasMascote
              focada={chatActive}
              digitando={Boolean(chatInput.trim())}
              enviando={atlasEnviando}
              tamanhoReduzido
              onClick={() => {
                setChatActive(true);
                chatInputRef.current?.focus();
              }}
            />
          </div>
          {/*
            Caixa do Tilo no modelo do ChatGPT (29/11/2026, pedido do dono): caixa
            arredondada com o texto em cima; embaixo "+" à esquerda e, à direita, o
            modo ("Tilo Criar ⌄", abre o menu Criar), o microfone (ditado do navegador,
            só aparece onde existe) e o enviar redondo. Logo abaixo, a bandeja presa à
            caixa com os atalhos. A lógica do chat não mudou.
          */}
          <motion.div {...revealProps(INTRO.chatDelay, 14)} className="relative z-[32]">
            <div
              ref={welcomeChatRef}
              data-dashboard-tour="home-atlas-chat"
              role="search"
              aria-label="Assistente Tilo"
              aria-expanded={chatActive}
              onClick={() => {
                setChatActive(true);
                chatInputRef.current?.focus();
              }}
              className="velo-home-atlas relative z-[2] flex flex-col justify-between"
              style={{
                height: 128,
                boxSizing: "border-box",
                padding: "20px 12px 12px 22px",
                borderRadius: 20,
                border: chatActive ? "1px solid #D4D4D8" : "1px solid #E4E4E7",
                background: "#FFFFFF",
                boxShadow: chatActive
                  ? "0 1px 2px rgba(0,0,0,0.04), 0 10px 28px rgba(17,17,20,0.08)"
                  : "0 1px 2px rgba(0,0,0,0.04), 0 6px 18px rgba(17,17,20,0.04)",
                cursor: "text",
                transition: "border-color 200ms ease, box-shadow 240ms ease",
              }}
            >
              <form onSubmit={handleChatSubmit} style={{ display: "block", minWidth: 0 }}>
                <span style={{ position: "relative", display: "flex", alignItems: "center", minWidth: 0, height: 24 }}>
                  <AnimatePresence mode="wait" initial={false}>
                    {!chatActive && !chatInput.trim() && (
                      <AnimatedPromptText
                        key={CHAT_PROMPT_SUGGESTIONS[promptSuggestionIndex]}
                        text={CHAT_PROMPT_SUGGESTIONS[promptSuggestionIndex]}
                        reduceMotion={Boolean(reduceMotion)}
                      />
                    )}
                  </AnimatePresence>
                  <input
                    ref={chatInputRef}
                    value={chatInput}
                    onFocus={() => setChatActive(true)}
                    onChange={(event) => setChatInput(event.target.value)}
                    aria-label="Mensagem para o Tilo"
                    placeholder={chatActive ? "Trabalhe com o Tilo" : ""}
                    className="velo-home-atlas-texto"
                    style={{
                      width: "100%",
                      minWidth: 0,
                      border: 0,
                      outline: 0,
                      padding: 0,
                      background: "transparent",
                      color: "#18181B",
                      caretColor: "#18181B",
                      fontSize: 16,
                      lineHeight: "24px",
                      position: "relative",
                      zIndex: 1,
                    }}
                  />
                </span>
              </form>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Abrir o catálogo"
                  title="Abrir o catálogo"
                  className="velo-home-btn flex h-9 w-9 items-center justify-center rounded-full text-[#18181B]"
                  onClick={(event) => {
                    event.stopPropagation();
                    navigate("/dashboard/catalogo");
                  }}
                >
                  <PlusSignIcon size={20} strokeWidth={1.6} aria-hidden="true" />
                </button>

                <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
                  {/* Modo, no lugar do "GPT-6.2 Astra Medium": abre os atalhos de Criar. */}
                  <div ref={menuCriarRef} className="relative">
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={menuCriarAberto}
                      onClick={() => setMenuCriarAberto((aberto) => !aberto)}
                      className="velo-home-btn flex h-9 items-center gap-1.5 rounded-full px-3 text-[15px] text-[#18181B]"
                    >
                      <span className="font-medium">Tilo</span>
                      <span className="text-[#8A8A8F]">Criar</span>
                      <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-[#8A8A8F]" strokeWidth={2} />
                    </button>
                    <AnimatePresence>
                      {menuCriarAberto && (
                        <motion.div
                          role="menu"
                          initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: reduceMotion ? 0 : 0.14, ease: "easeOut" }}
                          className="absolute right-0 top-[calc(100%+6px)] z-50 w-[220px] rounded-[14px] border border-[#E4E4E7] bg-white p-1"
                          style={{ boxShadow: "0 10px 30px rgba(17,17,20,0.10)" }}
                        >
                          {TILO_CREATE_ACTIONS.map((acao) => (
                            <button
                              key={acao.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuCriarAberto(false);
                                navigate(acao.rota);
                              }}
                              className="velo-home-menu-item flex h-9 w-full items-center rounded-[10px] px-2.5 text-left text-[14px] text-[#18181B]"
                            >
                              {acao.rotulo}
                            </button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {ditadoDisponivel ? (
                    <button
                      type="button"
                      aria-label={ouvindo ? "Parar ditado" : "Ditar mensagem"}
                      title={ouvindo ? "Parar ditado" : "Ditar mensagem"}
                      aria-pressed={ouvindo}
                      onClick={alternarDitado}
                      className={`velo-home-btn flex h-9 w-9 items-center justify-center rounded-full ${
                        ouvindo ? "bg-[#FEE2E2] text-[#DC2626]" : "text-[#18181B]"
                      }`}
                    >
                      <Mic01Icon size={19} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  ) : null}

                  <button
                    type="button"
                    aria-label={atlasEnviando ? "Parar resposta" : "Enviar"}
                    className="velo-home-enviar ml-1 flex h-10 w-10 items-center justify-center rounded-full bg-[#2563EB] text-white"
                    disabled={!atlasEnviando && chatActive && !podeEnviar}
                    onClick={() => {
                      if (atlasEnviando) {
                        pararResposta();
                        return;
                      }
                      if (!chatActive) {
                        setChatActive(true);
                        chatInputRef.current?.focus();
                        return;
                      }
                      enviarDaCaixa();
                    }}
                    style={{
                      opacity: !atlasEnviando && chatActive && !podeEnviar ? 0.45 : 1,
                      cursor: !atlasEnviando && chatActive && !podeEnviar ? "default" : "pointer",
                    }}
                  >
                    {atlasEnviando ? <span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-current" /> : <ArrowUp02Icon size={19} strokeWidth={2} aria-hidden="true" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Bandeja presa à caixa ("Choose project · Files · Plugins" da referência). */}
            <div
              className="relative z-[1] mx-4 -mt-6 flex h-[76px] items-end justify-between rounded-b-[22px] border border-t-0 border-[#EDEDEF] bg-[#F7F7F8] px-3 pb-3"
              onClick={(event) => event.stopPropagation()}
            >
              {/*
                30/11/2026 (pedido do dono): cada botão tem função no fluxo de publicação.
                Escolher produto faz o Tilo perguntar o que a pessoa quer vender (sem painel
                de busca: favoritos e filtros ficam no Catálogo); Produtos abre a vitrine do
                Tilo na conversa; Integrações mostra o estado real do Mercado Livre.
              */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={escolherProdutoComTilo}
                  className="velo-home-bandeja flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 text-[14px] text-[#3F3F46]"
                >
                  <PackageIcon size={17} strokeWidth={1.5} aria-hidden="true" />
                  Escolher produto
                </button>
                <button
                  type="button"
                  onClick={abrirVitrineDoTilo}
                  title="O Tilo separa produtos para você"
                  className="velo-home-bandeja flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 text-[14px] text-[#3F3F46]"
                >
                  <Files01Icon size={17} strokeWidth={1.5} aria-hidden="true" />
                  Produtos
                </button>
                <TiloIntegracoes />
              </div>
              {temHistorico ? (
                <div ref={historyMenuRef} className="velo-home-atlas-conversas">
                  <AtlasHistoryMenu
                    userId={user?.id}
                    activeThreadId={threadId}
                    onSelectThread={abrirConversa}
                    onThreadDeleted={aoApagarConversa}
                    triggerLabel="Conversas"
                    triggerStyle={{ height: 36, minHeight: 36, borderRadius: 999, color: "#3F3F46", fontSize: 14, background: "transparent", border: 0 }}
                  />
                </div>
              ) : null}
            </div>
          </motion.div>

          {/*
            "Veja o que a Velo pode fazer" (o "See what Work can do" da referência), no
            lugar do card de próximo passo: agentes, Mercado Livre (status real) e um
            pedido de anúncio ao Tilo. Some quando o chat abre, como o card antigo.
          */}
          <motion.section
            {...revealProps(INTRO.bandDelays[0], 10)}
            aria-label="Veja o que a Velo pode fazer"
            aria-hidden={chatActive}
            className="mt-10"
            style={{
              opacity: chatActive ? 0 : 1,
              pointerEvents: chatActive ? "none" : "auto",
              transition: "opacity 260ms ease",
            }}
          >
            <p className="mb-4 flex items-center gap-2.5 pl-2 text-[15px] font-medium text-[#18181B]">
              {/* Lâmpada chapada como a da referência: bulbo amarelo com filamento e base cinza. */}
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[20px] w-[20px] shrink-0">
                <path
                  d="M12 2.2c-4.1 0-7.3 3.1-7.3 7.1 0 2.5 1.2 4.3 2.6 5.6.8.8 1.3 1.7 1.3 2.7v.4h6.8v-.4c0-1 .5-1.9 1.3-2.7 1.4-1.3 2.6-3.1 2.6-5.6 0-4-3.2-7.1-7.3-7.1Z"
                  fill="#F5C518"
                />
                <path
                  d="M9.6 9.6c.5-.6 1.3-.6 1.8 0 .3.4.3 1-.1 1.4M14.4 9.6c-.5-.6-1.3-.6-1.8 0-.3.4-.3 1 .1 1.4M10.4 11.2 11 18M13.6 11.2 13 18"
                  fill="none"
                  stroke="#FFF4C7"
                  strokeWidth="1.15"
                  strokeLinecap="round"
                />
                <rect x="8.6" y="18" width="6.8" height="1.9" rx=".9" fill="#A1A1AA" />
                <rect x="9.1" y="19.6" width="5.8" height="1.8" rx=".9" fill="#71717A" />
                <path d="M10.4 21.3h3.2l-.5.9h-2.2Z" fill="#52525B" />
              </svg>
              Veja o que a Velo pode fazer
            </p>
            <div className="grid grid-cols-3 gap-3">
              {cardsDaHome.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.acao}
                  className="velo-home-card group flex flex-col rounded-[22px] bg-[#F4F4F5] px-5 pb-5 pt-4 text-left"
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <SelosDoCard selos={card.selos} />
                    <span className="velo-home-testar flex h-8 shrink-0 items-center whitespace-nowrap rounded-full border border-[#DDDDE1] px-3.5 text-[13.5px] text-[#18181B]">
                      {card.botao}
                    </span>
                  </span>
                  <span className="mt-3 block truncate text-[15px] font-medium leading-[22px] tracking-[-0.01em] text-[#18181B]">
                    {card.titulo}
                  </span>
                  <span className="mt-1 line-clamp-2 block text-[14px] leading-[20px] text-[#71717A]">{card.texto}</span>
                </button>
              ))}
            </div>
          </motion.section>

          <AnimatePresence>
            {chatActive && (
              <motion.div
                ref={suggestionListRef}
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ delay: reduceMotion ? 0 : 0.12, duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="absolute left-0 right-0 top-[196px] z-[33] flex flex-col"
                style={{ background: PAGE_BG }}
              >
                {CHAT_SUGGESTIONS.map((suggestion, index) => (
                  <motion.button
                    key={suggestion}
                    type="button"
                    initial={reduceMotion ? false : { opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -6 }}
                    transition={{ delay: reduceMotion ? 0 : 0.18 + index * 0.06, duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => void enviarParaAtlas(suggestion)}
                    onMouseEnter={() => setHoveredSuggestion(suggestion)}
                    onMouseLeave={() => setHoveredSuggestion(null)}
                    onFocus={() => setHoveredSuggestion(suggestion)}
                    onBlur={() => setHoveredSuggestion(null)}
                    className="flex h-11 items-center gap-3 rounded-[8px] px-3 text-left text-[15px] focus-visible:outline-none"
                    style={{
                      background: hoveredSuggestion === suggestion ? "#F4F4F5" : "transparent",
                      color: hoveredSuggestion === suggestion ? "#18181B" : "#71717A",
                      transition: "background-color 160ms ease, color 160ms ease",
                    }}
                    whileTap={reduceMotion ? undefined : { scale: 0.995 }}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" style={{ opacity: hoveredSuggestion === suggestion ? 0.9 : 0.55 }}>
                      <path d="M4 12h14M13 7l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{suggestion}</span>
                  </motion.button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Barra de baixo: só o "Explorar tudo" da referência. */}
      <motion.nav
        {...revealProps(INTRO.bandDelays[1], 8)}
        aria-label="Explorar projetos"
        data-dashboard-tour="home-primeiros-passos"
        // pr maior: o balão de suporte (fixo no canto) não cobre o "Explorar tudo".
        className="flex h-[66px] shrink-0 items-stretch justify-end border-t border-[#EDEDEF] pl-7 pr-[92px]"
        style={{ background: PAGE_BG }}
      >
        <button
          type="button"
          onClick={go("/dashboard/projetos")}
          className="velo-home-aba flex items-center gap-1.5 px-2.5 text-[14px] font-medium text-[#18181B]"
        >
          Explorar tudo
          <ArrowUpRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </button>
      </motion.nav>

      <VideoTutorialModal
        open={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        title={TUTORIAL_INICIO.title}
        description={TUTORIAL_INICIO.description}
        src={TUTORIAL_INICIO.src}
        aspectPadding={TUTORIAL_INICIO.aspectPadding}
      />
    </main>
  );
};

// No celular o Início é a vitrine dos mais vendidos (19/12/2026), com o botão para o
// catálogo completo. No desktop o Catálogo é o início (22/12/2026): /dashboard leva
// a ele, e o chat do Tilo só abre pelo "Novo chat" ou com ideia da landing
// (src/lib/entradaNoPainel.ts).
const DashboardHomeRoute = () => {
  const isMobile = useIsMobile();
  const { pathname, search, hash, state } = useLocation();
  // Decidido uma vez, ao abrir a página: a ideia da landing é consumida pelo chat
  // logo depois, e refazer a conta tiraria a pessoa da conversa. A largura vem
  // direto da janela porque o useIsMobile ainda responde "desktop" no primeiro render.
  const [irAoCatalogo] = useState(
    () =>
      pathname === "/dashboard" &&
      typeof window !== "undefined" &&
      window.innerWidth >= 768 &&
      !veioPeloNovoChat(state) &&
      !temIdeiaDaLanding(),
  );

  // Parâmetros e hash seguem junto (retornos de OAuth do ML, checkout etc. são
  // tratados pelo layout em qualquer página do painel).
  if (irAoCatalogo) return <Navigate to={{ pathname: "/dashboard/catalogo", search, hash }} replace />;
  if (isMobile) return <MobileInicioVitrine />;

  return <DashboardHomePage />;
};

export default DashboardHomeRoute;
