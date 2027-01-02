import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowUp,
  Plus,
  MessageSquare,
  PackageSearch,
  PlayCircle,
  Trash2,
  ArrowLeft,
  Archive,
  LogOut,
  Menu,
  MoreHorizontal,
  Rocket,
  Search,
  Settings,
  ShoppingBag,
  SquarePen,
  Square,
  Store,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePlan } from "@/hooks/usePlan";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import AtlasAvatarIcon from "@/components/dashboard/AtlasAvatarIcon";
import TiloAbrirSuporte from "@/components/dashboard/TiloAbrirSuporte";
import {
  acaoDeAbrirSuporte,
  intencaoDeSuporte,
  RESPOSTA_PEDIDO_DE_SUPORTE,
  type AtlasOpenSupportAction,
} from "@/lib/tiloSuporte";
import AtlasMessageText from "@/components/dashboard/AtlasMessageText";
import AtlasThinkingText from "@/components/dashboard/AtlasThinkingText";
import { TiloConfirmarAcao, type AcaoParaConfirmar } from "@/components/dashboard/TiloConfirmarAcao";
import { conferirInterrupcao, chamarTilo, tiloPedePlano, type EventoAoVivo } from "@/lib/tiloStream";
import { useAuth } from "@/contexts/AuthContext";
import { useAtlasNavegacao, type NichoDaVitrine } from "@/contexts/AtlasChatContext";
import TiloProdutosCarrossel from "@/components/dashboard/TiloProdutosCarrossel";
import AtlasProductCarousel from "@/components/dashboard/AtlasProductCarousel";
import VideoTutorialModal from "@/components/dashboard/VideoTutorialModal";
import { TUTORIAL_CONTA_VENDEDOR } from "@/lib/tutorialMercadoLivre";
import { supabase } from "@/integrations/supabase/client";
import AtlasPublishComposer from "@/components/dashboard/AtlasPublishComposer";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import { salvarRetornoMl } from "@/lib/mlOauthRetorno";
import { veloToast } from "@/components/ui/velo-toast";
import { textoDaBolha } from "@/lib/ideiaDaLanding";
import { BotaoDeFoto, FotosDaMensagem, PreviasDasFotos } from "@/components/tilo/FotosDoTilo";
import { useFotosDoTilo } from "@/hooks/useFotosDoTilo";
import { lerAnexos, TEXTO_SO_FOTO, type AnexoDoTilo } from "@/lib/fotosDoTilo";
import { MAXIMO_DE_PRODUTOS_ESCOLHIDOS, type BriefingDaLoja } from "@/lib/briefingDaLoja";
import { deveMostrarRespostasDeCategoria } from "@/lib/tiloRespostasRapidas";

type ThreadRow = { id: string; title: string; updated_at: string };
type MessageRow = {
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
};

type AtlasProductCardAction = {
  type: "product_card";
  product_id: string;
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

/** Abre o tutorial gravado da ativação da conta de vendedor sem sair da conversa. */
type AtlasWatchTutorialAction = {
  type: "watch_tutorial";
  label: string;
};

type AtlasPublishMlAction = {
  type: "publish_ml";
  label: string;
  product_id: string;
  variant?: "primary";
};

/** Vitrine do guia renderizada dentro da própria mensagem. */
type AtlasOpenShowcaseAction = {
  type: "open_showcase";
  label: string;
  niche?: NichoDaVitrine;
};

type AtlasStoreProductsAction = {
  type: "store_products";
  label: string;
  products: Array<Pick<AtlasProductCardAction, "product_id" | "product">>;
};

type AtlasAction =
  | AtlasOpenSupportAction
  | AtlasNavigationAction
  | AtlasPublishMlAction
  | AtlasProductCardAction
  | AtlasQuickReplyAction
  | AtlasConnectMlAction
  | AtlasWatchTutorialAction
  | AtlasOpenShowcaseAction
  | AtlasStoreProductsAction
  | ({ type: "confirm_action" } & AcaoParaConfirmar);

/** Mensagem só com foto: o texto padrão não aparece no balão. */
const soTemFoto = (m: MessageRow) => m.content === TEXTO_SO_FOTO && lerAnexos(m.product_data).length > 0;

type AtlasMessageData = {
  anexos?: AnexoDoTilo[];
  actions?: AtlasAction[];
  briefing?: BriefingDaLoja | null;
  memoria_atualizada?: boolean;
};

type AtlasFunctionResponse = {
  message?: string;
  error?: string;
  actions?: AtlasAction[];
  briefing?: BriefingDaLoja | null;
  memoriaAtualizada?: boolean;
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
  if (candidate.type === "watch_tutorial") {
    return typeof candidate.label === "string";
  }
  if (candidate.type === "open_showcase") {
    return typeof candidate.label === "string";
  }
  if (candidate.type === "store_products") {
    return typeof candidate.label === "string" && Array.isArray(candidate.products) && candidate.products.length > 0 && candidate.products.every((p) =>
      !!p && typeof p === "object" && typeof (p as Record<string, unknown>).product_id === "string"
    );
  }
  // Sem este caso, a ação de publicar era descartada aqui e o passo 5 chegava
  // ao usuário só com o atalho para o catálogo — nunca com o botão que publica.
  if (candidate.type === "publish_ml") {
    return typeof candidate.label === "string" && typeof candidate.product_id === "string";
  }
  if (candidate.type === "open_support") {
    return typeof candidate.label === "string" && typeof candidate.message === "string" && !!candidate.message;
  }
  if (candidate.type === "confirm_action") {
    return typeof candidate.proposta_id === "string" && typeof candidate.acao === "string" && typeof candidate.anuncio_id === "string" && Array.isArray(candidate.mudancas);
  }
  return false;
};

// Mesmo teto do painel lateral (12). Com 3, o passo 1 do guia perdia metade das
// categorias sugeridas e a vitrine podia ser cortada junto com elas.
const normalizeAtlasActions = (value: unknown): AtlasAction[] => {
  if (!Array.isArray(value)) return [];
  return value.filter(isAtlasAction).slice(0, 12);
};

const formatMargin = (margin?: number | null) => {
  if (typeof margin !== "number" || !Number.isFinite(margin)) return "Margem a verificar";
  return `${Math.round(margin)}% de margem`;
};

const formatPrice = (price?: number | null) => {
  if (typeof price !== "number" || !Number.isFinite(price)) return null;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(price);
};

const AtlasAvatar = ({ size = 28 }: { size?: number }) => (
  <AtlasAvatarIcon size={size} style={{ display: "block" }} />
);

const AtlasChatPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Botões de "ir para a página": preservam a conversa no painel lateral e
  // disparam a pergunta automática da tela de destino.
  const navegarPeloAtlas = useAtlasNavegacao();
  const params = useParams<{ threadId?: string }>();
  const threadId = params.threadId ?? null;
  const queryClient = useQueryClient();
  const [conectandoMl, setConectandoMl] = useState(false);
  const [tutorialAberto, setTutorialAberto] = useState(false);
  const [aoVivo, setAoVivo] = useState<EventoAoVivo | null>(null);
  const [respondendo, setRespondendo] = useState(false);
  const envioRef = useRef<AbortController | null>(null);
  const pararResposta = () => {
    envioRef.current?.abort();
    envioRef.current = null;
    setRespondendo(false);
    setAoVivo(null);
  };
  useEffect(() => {
    setRespondendo(false);
    setAoVivo(null);
    return () => {
      envioRef.current?.abort();
      envioRef.current = null;
    };
  }, [threadId]);

  // Clique em Confirmar no card de ação: grava o resultado no card e a frase do resultado na conversa.
  const registrarResultado = async (message: MessageRow, indice: number, resultado: { ok: boolean; message: string; incerto?: boolean }) => {
    if (!user?.id || !threadId) return;
    const acoes = (message.product_data?.actions ?? []).map((a, i) => (i === indice ? { ...a, resultado } : a));
    const productData = { ...(message.product_data ?? {}), actions: acoes };
    await supabase.from("atlas_messages" as never).update({ product_data: productData } as never).eq("id", message.id);
    await supabase
      .from("atlas_messages" as never)
      .insert({ thread_id: threadId, user_id: user.id, role: "assistant", content: resultado.message } as never);
    await queryClient.invalidateQueries({ queryKey: ["atlas-messages", threadId] });
  };
  // Inicia o OAuth do Mercado Livre a partir do próprio chat. O helper só
  // redireciona para auth.mercadolivre.com, então uma resposta adulterada da
  // função não consegue mandar o usuário para outro domínio.
  const conectarMercadoLivre = async () => {
    if (conectandoMl) return;
    setConectandoMl(true);
    try {
      // Mesma aba: ao voltar do Mercado Livre, a conversa é reaberta no mesmo ponto.
      salvarRetornoMl({
        origem: "atlas",
        rota: `${window.location.pathname}${window.location.search}`,
        threadId,
      });
      await startMercadoLivreOAuth({ novaAba: false });
      setConectandoMl(false);
    } catch (erro) {
      setConectandoMl(false);
      veloToast.error(erro instanceof Error ? erro.message : "Não foi possível abrir a conexão com o Mercado Livre");
    }
  };

  const [input, setInput] = useState("");
  const [pendingFirstMessage, setPendingFirstMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // ── Mobile ───────────────────────────────────────────────────────────────
  // No celular a tela vira um app de chat: gaveta de conversas, barra de topo
  // enxuta e composer em pílula. O desktop segue com a sidebar fixa.
  const isMobile = useIsMobile();
  const { plan: planoAtual } = usePlan();
  const upgradeModal = useUpgradeModal();
  const rotuloDoPlano = planoAtual === "gratis" ? "Assinar plano" : "Melhorar plano";
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [buscaConversa, setBuscaConversa] = useState("");
  const [buscaVisivel, setBuscaVisivel] = useState(false);
  const [sugestoesAbertas, setSugestoesAbertas] = useState(false);

  // Read ?first=... once and stash so we can send right after thread loads
  useEffect(() => {
    const url = new URL(window.location.href);
    const first = url.searchParams.get("first");
    if (first) {
      setPendingFirstMessage(first);
      url.searchParams.delete("first");
      window.history.replaceState({}, "", url.toString());
    }
  }, [threadId]);

  // If no threadId, create a new thread and navigate
  useEffect(() => {
    if (!user?.id || threadId) return;
    (async () => {
      const { data, error } = await supabase
        .from("atlas_threads" as never)
        .insert({ user_id: user.id, title: "Nova conversa" })
        .select("id")
        .single();
      if (error || !data) {
        veloToast.error("Não foi possível criar conversa");
        return;
      }
      navigate(`/dashboard/atlas/${(data as { id: string }).id}${window.location.search}`, {
        replace: true,
      });
    })();
  }, [user?.id, threadId, navigate]);

  const threadsQuery = useQuery({
    queryKey: ["atlas-threads", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async (): Promise<ThreadRow[]> => {
      const { data, error } = await supabase
        .from("atlas_threads" as never)
        .select("id, title, updated_at")
        .eq("user_id", user!.id)
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data as ThreadRow[]) ?? [];
    },
  });

  const messagesQuery = useQuery({
    queryKey: ["atlas-messages", threadId],
    enabled: Boolean(threadId && user?.id),
    queryFn: async (): Promise<MessageRow[]> => {
      const { data, error } = await supabase
        .from("atlas_messages" as never)
        .select("id, role, content, created_at, product_data")
        .eq("thread_id", threadId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as MessageRow[]) ?? [];
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (entrada: string | { texto: string; produtosDaLoja?: string[]; anexos?: AnexoDoTilo[] }) => {
      const text = typeof entrada === "string" ? entrada : entrada.texto;
      const produtosDaLoja = typeof entrada === "string" ? undefined : entrada.produtosDaLoja;
      const anexos = typeof entrada === "string" ? undefined : entrada.anexos;
      if (!user?.id || !threadId) throw new Error("Sem sessão ou thread");
      if (envioRef.current) return null;
      const controle = new AbortController();
      envioRef.current = controle;
      setRespondendo(true);
      let respostaSalvaId: string | null = null;
      try {
      // 1) insere mensagem do usuário
      const { data: userMsg, error: insertErr } = await supabase
        .from("atlas_messages" as never)
        .insert({ thread_id: threadId, user_id: user.id, role: "user", content: text, product_data: anexos?.length ? { anexos } : null })
        .select("id, role, content, created_at, product_data")
        .single();
      if (insertErr) throw insertErr;
      conferirInterrupcao(controle.signal);

      // refresh local
      queryClient.setQueryData<MessageRow[]>(["atlas-messages", threadId], (prev) => [
        ...(prev ?? []),
        userMsg as MessageRow,
      ]);

      // 2) chama edge function
      const historico = queryClient.getQueryData<MessageRow[]>(["atlas-messages", threadId]) ?? [];
      const prior = historico.map((m) => ({ role: m.role, content: m.content, product_data: m.product_data }));
      // Suporte pelo Tilo (src/lib/tiloSuporte.ts), igual ao painel do chat:
      // pedido de suporte responde sem IA; relato de problema ganha o cartão.
      const intencao = intencaoDeSuporte(text);
      let atlasResponse: AtlasFunctionResponse | null;
      if (intencao === "pedido") {
        atlasResponse = { message: RESPOSTA_PEDIDO_DE_SUPORTE, actions: [] };
      } else {
        // Tilo agente: o texto aparece enquanto chega (streaming).
        atlasResponse = await chamarTilo<AtlasFunctionResponse>({ signal: controle.signal, body: { messages: prior, ...(produtosDaLoja ? { produtosDaLoja } : {}), pageContext: { rota: window.location.pathname, nome: "Chat do Tilo" } }, aoAtualizar: (estado) => { if (!controle.signal.aborted) setAoVivo(estado); } });
      }
      const reply = atlasResponse?.message;
      let actions = normalizeAtlasActions(atlasResponse?.actions);
      if (intencao && !actions.some((action) => action.type === "open_support")) {
        const relatoAnterior =
          text.length < 40
            ? [...historico].reverse().find((m) => m.role === "user" && m.content !== text && m.content.trim().length >= 15)?.content
            : undefined;
        actions = [acaoDeAbrirSuporte(relatoAnterior ? `${relatoAnterior.trim()}\n\n${text}` : text), ...actions];
      }
      if (!reply) throw new Error(atlasResponse?.error || "Resposta vazia");

      conferirInterrupcao(controle.signal);
      // 3) insere resposta
      const { data: aiMsg, error: aiErr } = await supabase
        .from("atlas_messages" as never)
        .insert({
          thread_id: threadId,
          user_id: user.id,
          role: "assistant",
          content: reply,
          product_data:
            actions.length > 0 || atlasResponse?.briefing || atlasResponse?.memoriaAtualizada
              ? {
                  actions,
                  briefing: atlasResponse?.briefing ?? null,
                  ...(atlasResponse?.memoriaAtualizada ? { memoria_atualizada: true } : {}),
                }
              : null,
        })
        .select("id, role, content, created_at, product_data")
        .single();
      if (aiErr) throw aiErr;
      respostaSalvaId = (aiMsg as MessageRow).id;
      conferirInterrupcao(controle.signal);

      // 4) se for a primeira mensagem do usuário, usa o texto como título
      const allMessages = queryClient.getQueryData<MessageRow[]>(["atlas-messages", threadId]) ?? [];
      if (allMessages.filter((m) => m.role === "user").length <= 1) {
        const title = text.length > 50 ? `${text.slice(0, 50)}…` : text;
        await supabase
          .from("atlas_threads" as never)
          .update({ title, updated_at: new Date().toISOString() })
          .eq("id", threadId);
      } else {
        await supabase
          .from("atlas_threads" as never)
          .update({ updated_at: new Date().toISOString() })
          .eq("id", threadId);
      }

      conferirInterrupcao(controle.signal);
      return aiMsg as MessageRow;
      } catch (erro) {
        if (controle.signal.aborted) return null;
        throw erro;
      } finally {
        if (controle.signal.aborted && respostaSalvaId) {
          const { error } = await supabase.from("atlas_messages").delete().eq("id", respostaSalvaId).eq("user_id", user.id);
          if (error) veloToast.error("Não consegui remover a resposta interrompida do histórico.");
        }
        if (envioRef.current === controle) {
          envioRef.current = null;
          setRespondendo(false);
          setAoVivo(null);
        }
      }
    },
    onSuccess: (aiMsg) => {
      if (!aiMsg) return;
      queryClient.setQueryData<MessageRow[]>(["atlas-messages", threadId], (prev) => [
        ...(prev ?? []),
        aiMsg,
      ]);
      queryClient.invalidateQueries({ queryKey: ["atlas-threads", user?.id] });
    },
    onError: (err: Error) => {
      // Sem plano o servidor recusa a conversa: mostra os planos em vez de só um erro.
      if (tiloPedePlano(err)) {
        upgradeModal.open({ origin: "atlas_sem_plano" });
        return;
      }
      veloToast.error(err.message || "Não foi possível enviar a mensagem");
    },
  });

  // Auto-envia pendingFirstMessage assim que thread estiver carregada
  useEffect(() => {
    if (!threadId || !pendingFirstMessage) return;
    if (messagesQuery.isLoading) return;
    if ((messagesQuery.data ?? []).length > 0) {
      setPendingFirstMessage(null);
      return;
    }
    const text = pendingFirstMessage;
    setPendingFirstMessage(null);
    sendMutation.mutate(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId, pendingFirstMessage, messagesQuery.isLoading, messagesQuery.data]);

  // autoscroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messagesQuery.data, respondendo]);

  // Foco no input — só no desktop: abrir o teclado sozinho no celular come
  // metade da tela antes de o usuário decidir escrever.
  useEffect(() => {
    if (isMobile) return;
    inputRef.current?.focus();
  }, [threadId, respondendo, isMobile]);

  // A gaveta fecha ao trocar de conversa, senão fica cobrindo o chat aberto.
  useEffect(() => {
    setGavetaAberta(false);
  }, [threadId]);

  const fotos = useFotosDoTilo();
  const podeMandar = Boolean(input.trim() || fotos.fotos.length) && !fotos.subindo;
  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!podeMandar || respondendo) return;
    setInput("");
    sendMutation.mutate({ texto: text || TEXTO_SO_FOTO, anexos: fotos.retirar() });
  };

  const handleNewThread = async () => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from("atlas_threads" as never)
      .insert({ user_id: user.id, title: "Nova conversa" })
      .select("id")
      .single();
    if (error || !data) {
      veloToast.error("Não foi possível criar conversa");
      return;
    }
    navigate(`/dashboard/atlas/${(data as { id: string }).id}`);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await supabase.from("atlas_threads" as never).delete().eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["atlas-threads", user?.id] });
    if (id === threadId) navigate("/dashboard/atlas");
  };

  const messages = messagesQuery.data ?? [];
  const threads = threadsQuery.data ?? [];
  const isThinking = respondendo;
  const hasMessages = messages.length > 0;

  const fontStyle = useMemo(() => ({ fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif' }), []);
  const renderAtlasActions = (message: MessageRow) => {
    const actions = normalizeAtlasActions(message.product_data?.actions);
    if (actions.length === 0) return null;

    // A conversa continua sem respostas prontas, exceto na escolha de categorias.
    // Só a mensagem mais recente tem botões clicáveis; nas outras etapas, nada muda.
    const respostasDeCategoria = deveMostrarRespostasDeCategoria(
      message.product_data?.briefing?.etapa,
      messages[messages.length - 1]?.id === message.id,
    )
      ? actions.filter((action): action is AtlasQuickReplyAction => action.type === "quick_reply")
      : [];
    // Atalhos de categoria (variant "primary") também saem da coluna: seis botões
    // escuros empilhados pesam tanto quanto os chips soltos que corrigimos antes.
    const atalhos = actions.filter(
      (action): action is AtlasNavigationAction =>
        action.type === "navigation" && action.variant === "primary",
    );
    // No celular os produtos saem da lista e viram uma grade de dois cards, no
    // formato de vitrine: a linha horizontal espremia foto, preço e botão numa
    // faixa de 60px e nada era legível.
    const produtosEmGrade = actions.filter(
      (action): action is AtlasProductCardAction => action.type === "product_card",
    );
    const produtosDaLoja = actions.find((action): action is AtlasStoreProductsAction => action.type === "store_products");
    const demais = actions.filter(
      (action): action is Exclude<AtlasAction, AtlasQuickReplyAction | AtlasStoreProductsAction> =>
        action.type !== "quick_reply" &&
        !(action.type === "navigation" && action.variant === "primary") &&
        action.type !== "product_card" &&
        action.type !== "store_products",
    );

    return (
      <div className="mt-3 flex flex-col gap-2">
        {produtosDaLoja && (
          <>
            <TiloProdutosCarrossel
              compacto={isMobile}
              onAbrir={(rota) => navigate(rota)}
              varios={{
                maximo: MAXIMO_DE_PRODUTOS_ESCOLHIDOS,
                onConfirmar: (selecionados) => sendMutation.mutate({
                  texto: `Escolhi estes produtos para a loja: ${selecionados.map((p) => p.titulo).join(", ")}`,
                  produtosDaLoja: selecionados.map((p) => p.id),
                }),
              }}
              produtos={produtosDaLoja.products.map((action) => ({
                id: action.product_id,
                titulo: action.product?.title ?? "Produto do catálogo Velo",
                imagem: action.product?.image_url,
                preco: formatPrice(action.product?.suggested_price),
                margem: typeof action.product?.margin_percent === "number" ? formatMargin(action.product.margin_percent) : null,
                rota: action.product?.route ?? `/dashboard/catalogo/${action.product_id}`,
              }))}
            />
            <button
              type="button"
              disabled={respondendo}
              onClick={() => sendMutation.mutate("Escolhe por mim")}
              className="inline-flex w-fit items-center rounded-lg border border-input bg-background px-3 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
            >
              Escolhe por mim
            </button>
          </>
        )}
        {produtosEmGrade.length > 0 && (
          <TiloProdutosCarrossel
            compacto={isMobile}
            onAbrir={(rota) => navigate(rota)}
            onEscolher={(p) => sendMutation.mutate(`Quero publicar este produto: ${p.titulo} (código ${p.id})`)}
            produtos={produtosEmGrade.map((action) => ({
              id: action.product_id,
              titulo: action.product?.title ?? "Produto do catálogo Velo",
              imagem: action.product?.image_url,
              preco: formatPrice(action.product?.suggested_price),
              margem: typeof action.product?.margin_percent === "number" ? formatMargin(action.product.margin_percent) : null,
              rota: action.product?.route ?? `/dashboard/catalogo/${action.product_id}`,
            }))}
          />
        )}
        {demais.map((action, index) => {
          if (action.type === "navigation") {
            return (
              <button
                key={`${action.type}-${action.route}-${index}`}
                type="button"
                onClick={() => void navegarPeloAtlas(action.route)}
                className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-left text-[12px] font-semibold text-neutral-700 shadow-[0_4px_14px_rgba(0,0,0,0.04)] transition-colors hover:bg-neutral-50"
              >
                <ArrowRight className="h-3.5 w-3.5 text-[#351078]" />
                <span className="truncate">{action.label}</span>
              </button>
            );
          }

          if (action.type === "confirm_action") {
            const indice = (message.product_data?.actions ?? []).indexOf(action);
            return (
              <TiloConfirmarAcao
                key={`confirmar-${action.anuncio_id}-${index}`}
                acao={action}
                onResultado={(resultado) => registrarResultado(message, indice, resultado)}
              />
            );
          }

          if (action.type === "open_support") {
            return <TiloAbrirSuporte key={`suporte-${index}`} mensagemId={message.id} texto={action.message} />;
          }

          if (action.type === "publish_ml") {
            return (
              <AtlasPublishComposer
                key={`publish-${action.product_id}-${index}`}
                produtoId={action.product_id}
                label={action.label}
              />
            );
          }

          // A vitrine do guia entra como carrossel na própria mensagem, no
          // lugar do modal que cobria a conversa.
          if (action.type === "open_showcase") {
            return <AtlasProductCarousel key={`vitrine-${index}`} nicho={action.niche ?? null} />;
          }

          // Quando o Mercado Livre recusa por conta inativa, o vídeo do passo a
          // passo fica ao lado da explicação — sem mandar a pessoa procurar.
          if (action.type === "watch_tutorial") {
            return (
              <button
                key={`${action.type}-${index}`}
                type="button"
                onClick={() => setTutorialAberto(true)}
                className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border !border-[#E4E7EC] bg-white px-3 py-1.5 text-left text-[12px] font-semibold text-[#353535] transition-colors hover:bg-[#F7F8FA]"
              >
                <PlayCircle className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={2.2} />
                <span className="truncate">{action.label}</span>
              </button>
            );
          }

          if (action.type === "connect_ml") {
            return (
              <button
                key={`${action.type}-${index}`}
                type="button"
                onClick={() => void conectarMercadoLivre()}
                disabled={conectandoMl}
                className="inline-flex w-fit max-w-full items-center gap-2 rounded-full bg-[#2563EB] px-3 py-1.5 text-left text-[12px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-wait disabled:opacity-60"
              >
                <span className="truncate">{conectandoMl ? "Abrindo o Mercado Livre…" : action.label}</span>
              </button>
            );
          }

          const product = action.product;
          const title = product?.title ?? "Produto do catálogo Velo";
          const route = product?.route ?? `/dashboard/catalogo/${action.product_id}`;
          const price = formatPrice(product?.suggested_price);

          return (
            <div
              key={`${action.type}-${action.product_id}-${index}`}
              className="flex max-w-[420px] items-center gap-3 rounded-lg border border-black/[0.08] bg-white p-2.5 shadow-[0_6px_18px_rgba(0,0,0,0.045)]"
            >
              <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-neutral-100">
                {product?.image_url ? (
                  <img src={product.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <PackageSearch className="h-5 w-5 text-neutral-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[12.5px] font-semibold leading-5 text-neutral-800">{title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    {formatMargin(product?.margin_percent)}
                  </span>
                  {price ? <span className="text-neutral-400">{price}</span> : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(route)}
                className="shrink-0 rounded-full bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Ver produto
              </button>
            </div>
          );
        })}

        {atalhos.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {atalhos.map((action, index) => (
              <button
                key={`atalho-${action.route}-${index}`}
                type="button"
                onClick={() => void navegarPeloAtlas(action.route)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border !border-[#D8E4FB] bg-[#F0F5FF] px-2.5 py-[6px] text-[12px] font-medium tracking-[-0.01em] text-[#1D4ED8] transition-[background-color,border-color,transform] duration-200 hover:-translate-y-px hover:!border-[#B9CFF8] hover:bg-[#E4EDFF]"
              >
                <ArrowUpRight className="h-3 w-3 shrink-0 text-[#2563EB]/70" strokeWidth={2.2} aria-hidden />
                <span className="truncate">{action.label}</span>
              </button>
            ))}
          </div>
        )}

        {respostasDeCategoria.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5" aria-label="Categorias da loja">
            {respostasDeCategoria.map((action, index) => (
              <button
                key={`categoria-${action.label}-${index}`}
                type="button"
                disabled={respondendo}
                onClick={() => sendMutation.mutate(action.message)}
                className="inline-flex h-8 max-w-full items-center rounded-full border border-input bg-background px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-wait disabled:opacity-60"
              >
                <span className="truncate">{action.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Atalhos da tela vazia: mesmas linhas de ação que o app de chat mostra logo
  // acima do campo, mas apontando para o que o Tilo realmente faz.
  const sugestoesMobile = [
    {
      icon: PackageSearch,
      label: "Encontrar produtos para vender",
      onClick: () => sendMutation.mutate("Me ajude a encontrar produtos para vender"),
    },
    {
      icon: Store,
      label: "Conectar o Mercado Livre",
      onClick: () => void conectarMercadoLivre(),
    },
    {
      icon: Rocket,
      label: "Publicar meu primeiro anúncio",
      onClick: () => sendMutation.mutate("Quero publicar meu primeiro anúncio"),
    },
  ];

  const conversasFiltradas = threads.filter((t) =>
    t.title.toLowerCase().includes(buscaConversa.trim().toLowerCase()),
  );

  // Atalhos do topo da gaveta. "Sair para o catálogo" vem primeiro: é a porta
  // de volta para o app, que antes só existia pelo botão de voltar do celular.
  const atalhosDaGaveta = [
    { icon: LogOut, label: "Sair para o catálogo", route: "/dashboard/catalogo" },
    { icon: Archive, label: "Publicações", route: "/dashboard/publicacoes" },
    { icon: ShoppingBag, label: "Pedidos", route: "/dashboard/pedidos" },
    { icon: MoreHorizontal, label: "Mais", route: "/dashboard" },
  ];

  if (isMobile) {
    const mostrarSugestoes = (!hasMessages && !isThinking) || sugestoesAbertas;

    return (
      <div data-atlas-chat className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-white text-[#111111]" style={fontStyle}>
        {/* Topo: gaveta de conversas, plano e nova conversa — nada mais. */}
        <header className="flex h-14 shrink-0 items-center justify-between px-1.5">
          <button
            type="button"
            onClick={() => setGavetaAberta(true)}
            aria-label="Suas conversas"
            className="grid h-10 w-10 place-items-center rounded-full transition-colors active:bg-black/[0.06]"
          >
            <Menu className="h-[22px] w-[22px]" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => upgradeModal.open()}
            className="inline-flex h-8 items-center rounded-full bg-[#F5F5F5] px-3.5 text-[14px] font-medium tracking-[-0.02em] text-[#111111] transition-transform active:scale-[0.97]"
          >
            {rotuloDoPlano}
          </button>

          <button
            type="button"
            onClick={handleNewThread}
            aria-label="Nova conversa"
            className="grid h-10 w-10 place-items-center rounded-full transition-colors active:bg-black/[0.06]"
          >
            <SquarePen className="h-[21px] w-[21px]" strokeWidth={1.9} />
          </button>
        </header>

        {/* Conversa */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4">
          {!hasMessages && !isThinking ? (
            <div className="flex h-full flex-col items-center justify-center gap-4">
              <AtlasAvatar size={44} />
              <h2 className="text-[22px] font-bold tracking-[-0.02em]">Em que posso ajudar?</h2>
            </div>
          ) : (
            <div className="flex flex-col gap-5 py-3">
              {messages.map((m) =>
                m.role === "user" ? (
                  /* Mensagem do usuário: balão azul da marca à direita, como na referência. */
                  <div key={m.id} className="flex flex-col items-end gap-2">
                    <FotosDaMensagem dados={m.product_data} />
                    {!soTemFoto(m) && (
                      <div className="max-w-[85%] rounded-[22px] bg-[#2563EB] px-4 py-2.5 text-[16px] leading-[1.5] text-white">
                        <span className="whitespace-pre-wrap">{textoDaBolha(m.content)}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Resposta do Tilo: texto solto, largura cheia, sem balão. */
                  <div key={m.id} className="text-[16px] leading-[1.6]">
                    <AtlasMessageText
                      content={m.content}
                      className="prose prose-sm max-w-none prose-p:my-2 prose-li:my-0.5 prose-headings:my-2"
                    />
                    {renderAtlasActions(m)}
                    {m.product_data?.memoria_atualizada && <p className="mt-2 text-[12px] text-neutral-400">Memória atualizada</p>}
                  </div>
                ),
              )}
              {isThinking && aoVivo?.texto && (
                <AtlasMessageText content={aoVivo.texto} className="prose prose-sm max-w-none prose-p:my-2 prose-li:my-0.5 prose-headings:my-2" />
              )}
              {isThinking && !(aoVivo?.texto && !aoVivo.ferramenta) && (
                <AtlasThinkingText className="text-[16px]" text={aoVivo?.ferramenta ?? undefined} />
              )}
            </div>
          )}
        </div>

        {/* Atalhos logo acima do campo, como no app de referência. */}
        {mostrarSugestoes && (
          <div className="shrink-0 px-5 pb-1 pt-2">
            {sugestoesMobile.map((sugestao) => (
              <button
                key={sugestao.label}
                type="button"
                onClick={() => {
                  setSugestoesAbertas(false);
                  sugestao.onClick();
                }}
                disabled={isThinking}
                className="flex w-full items-center gap-3.5 py-2.5 text-left text-[16px] transition-opacity active:opacity-60 disabled:opacity-40"
              >
                <sugestao.icon className="h-[22px] w-[22px] shrink-0 text-black/55" strokeWidth={1.6} />
                <span className="truncate">{sugestao.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Composer em pílula: "+" abre os atalhos, disco azul envia. */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-1.5"
        >
          <div {...fotos.eventos} className="rounded-[26px] bg-[#F4F4F4] px-2 py-1.5">
          <PreviasDasFotos fotos={fotos.fotos} aoRemover={fotos.remover} className="px-2 pb-2 pt-2" />
          <div className="flex items-end gap-1">
            <button
              type="button"
              onClick={() => setSugestoesAbertas((v) => !v)}
              aria-label="Atalhos"
              aria-expanded={mostrarSugestoes}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors active:bg-black/[0.08]"
            >
              <Plus className="h-[22px] w-[22px]" strokeWidth={2} />
            </button>
            <BotaoDeFoto
              aoEscolher={fotos.adicionar}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors active:bg-black/[0.08]"
            />
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={1}
              placeholder="Pergunte ao Tilo"
              /* 16px evita o zoom automático do iOS ao focar o campo. */
              className="max-h-[140px] min-h-[36px] flex-1 resize-none bg-transparent py-[7px] text-[16px] leading-[1.35] outline-none placeholder:text-black/40"
              disabled={isThinking}
            />
            <button
              type={isThinking ? "button" : "submit"}
              onClick={isThinking ? pararResposta : undefined}
              disabled={!isThinking && !podeMandar}
              aria-label={isThinking ? "Parar resposta" : "Enviar"}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#2563EB] text-white transition-opacity disabled:opacity-25"
            >
              {isThinking ? <Square className="h-3 w-3" fill="currentColor" /> : <ArrowUp className="h-[19px] w-[19px]" strokeWidth={2.6} />}
            </button>
          </div>
          </div>
        </form>

        {/* Gaveta de conversas */}
        {gavetaAberta && (
          <div className="fixed inset-0 z-[60]">
            <button
              type="button"
              aria-label="Fechar conversas"
              onClick={() => setGavetaAberta(false)}
              className="absolute inset-0 bg-black/40 animate-in fade-in duration-200"
            />
            <aside className="absolute inset-y-0 left-0 flex w-[86%] max-w-[340px] flex-col bg-white shadow-[8px_0_40px_rgba(0,0,0,0.18)] animate-in slide-in-from-left duration-200">
              {/* Título e lupa, como no topo da gaveta de referência. */}
              <div className="flex shrink-0 items-center justify-between px-5 pb-1 pt-[calc(14px+env(safe-area-inset-top))]">
                <span className="text-[26px] font-bold tracking-[-0.03em]">Tilo</span>
                <button
                  type="button"
                  onClick={() => setBuscaVisivel((v) => !v)}
                  aria-label="Buscar conversa"
                  aria-expanded={buscaVisivel}
                  className="grid h-10 w-10 place-items-center rounded-full transition-colors active:bg-black/[0.06]"
                >
                  <Search className="h-[22px] w-[22px]" strokeWidth={2} />
                </button>
              </div>

              {/* A busca só aparece ao tocar na lupa — o campo fixo roubava o topo. */}
              {buscaVisivel && (
                <div className="shrink-0 px-4 pb-1 pt-1">
                  <div className="flex items-center gap-2 rounded-full bg-[#F4F4F4] px-3.5 py-2.5">
                    <Search className="h-4 w-4 shrink-0 text-black/40" strokeWidth={2} />
                    <input
                      autoFocus
                      value={buscaConversa}
                      onChange={(e) => setBuscaConversa(e.target.value)}
                      placeholder="Buscar conversa"
                      className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-black/40"
                    />
                  </div>
                </div>
              )}

              {/* Atalhos de seção. O primeiro é a saída do Tilo. */}
              <nav className="shrink-0 px-2 pt-3">
                {atalhosDaGaveta.map((atalho) => (
                  <button
                    key={atalho.label}
                    type="button"
                    onClick={() => {
                      setGavetaAberta(false);
                      navigate(atalho.route);
                    }}
                    className="flex w-full items-center gap-4 rounded-xl px-3 py-2.5 text-left transition-colors active:bg-black/[0.05]"
                  >
                    <atalho.icon className="h-[22px] w-[22px] shrink-0 text-black/75" strokeWidth={1.8} />
                    <span className="truncate text-[17px] font-medium">{atalho.label}</span>
                  </button>
                ))}
              </nav>

              <p className="shrink-0 px-5 pb-1 pt-5 text-[15px] font-bold">Recentes</p>

              <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-[96px]">
                {conversasFiltradas.length === 0 ? (
                  <p className="px-3 py-6 text-center text-[13px] text-black/40">
                    {buscaConversa ? "Nenhuma conversa encontrada." : "Suas conversas aparecerão aqui."}
                  </p>
                ) : (
                  conversasFiltradas.map((t) => {
                    const ativa = t.id === threadId;
                    return (
                      <div
                        key={t.id}
                        className={`group flex items-center gap-1 rounded-xl transition-colors ${
                          ativa ? "bg-[#EFF4FF]" : "active:bg-black/[0.05]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/dashboard/atlas/${t.id}`)}
                          className="min-w-0 flex-1 truncate px-3 py-3 text-left text-[16px]"
                          style={{ color: ativa ? "#2563EB" : "#111111", fontWeight: ativa ? 600 : 400 }}
                        >
                          {t.title}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDelete(t.id, e)}
                          aria-label={`Excluir ${t.title}`}
                          className="mr-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-black/20 transition-colors active:bg-black/[0.06] active:text-rose-500"
                        >
                          <Trash2 className="h-[16px] w-[16px]" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Barra flutuante do rodapé: nova conversa + configurações. */}
              <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 bg-gradient-to-t from-white via-white to-transparent px-4 pb-[calc(14px+env(safe-area-inset-bottom))] pt-6">
                <button
                  type="button"
                  onClick={() => {
                    setGavetaAberta(false);
                    void handleNewThread();
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 py-3 text-[16px] font-semibold text-white shadow-[0_6px_18px_rgba(37,99,235,0.35)] transition-transform active:scale-95"
                >
                  <SquarePen className="h-[19px] w-[19px]" strokeWidth={2} />
                  Nova conversa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGavetaAberta(false);
                    navigate("/dashboard/configuracoes");
                  }}
                  aria-label="Configurações"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#F4F4F4] text-black/70 transition-transform active:scale-95"
                >
                  <Settings className="h-[21px] w-[21px]" strokeWidth={1.9} />
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>
    );
  }

  return (
    <main
      data-atlas-chat
      className="min-h-full w-full bg-[#f4f4f4] text-[#111111] flex"
      style={fontStyle}
    >
      {/* Sidebar de threads */}
      <aside className="hidden md:flex w-[260px] shrink-0 flex-col border-r border-black/[0.06] bg-white">
        <div className="p-3 border-b border-black/[0.06]">
          <button
            onClick={handleNewThread}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-white text-[13px] font-semibold py-2.5 hover:bg-[#1D4ED8] transition-opacity"
          >
            <Plus className="h-4 w-4" /> Nova conversa
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {threads.length === 0 && (
            <p className="text-[12px] text-neutral-400 px-3 py-4 text-center">
              Suas conversas com o Tilo aparecerão aqui.
            </p>
          )}
          {threads.map((t) => {
            const active = t.id === threadId;
            return (
              <div
                key={t.id}
                onClick={() => navigate(`/dashboard/atlas/${t.id}`)}
                className={`group flex items-center gap-2 rounded-lg px-3 py-2 cursor-pointer text-[13px] transition-colors ${
                  active ? "bg-neutral-100 text-neutral-900 font-semibold" : "text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                <span className="flex-1 truncate">{t.title}</span>
                <button
                  type="button"
                  onClick={(e) => handleDelete(t.id, e)}
                  className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-rose-500 transition-colors"
                  aria-label="Excluir conversa"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Coluna do chat */}
      <section className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between px-6 py-4 border-b border-black/[0.06] bg-white">
          <button
            onClick={() => navigate("/dashboard")}
            className="md:hidden inline-flex items-center gap-1.5 text-[13px] text-neutral-600"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
          <div className="flex items-center gap-2.5">
            <AtlasAvatar size={28} />
            <div>
              <div className="text-[14px] font-bold text-neutral-900 leading-none">Tilo</div>
              <div className="text-[11px] text-neutral-500 mt-0.5">Seu agente de vendas</div>
            </div>
          </div>
          <button
            onClick={handleNewThread}
            aria-label="Nova conversa"
            className="md:hidden inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-700"
          >
            <Plus className="h-4 w-4" />
          </button>
          <div className="hidden md:block" />
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className="mx-auto max-w-[760px] flex flex-col gap-6">
            {!hasMessages && !isThinking && (
              <div className="flex flex-col items-center text-center pt-10 gap-3">
                <AtlasAvatar size={56} />
                <h2 className="text-[20px] font-bold text-neutral-900">Olá, eu sou o Tilo</h2>
                <p className="text-[14px] text-neutral-500 max-w-[420px]">
                  Sou seu agente de vendas: posso ajudar a encontrar produtos, conectar o Mercado Livre e tirar dúvidas. Por onde quer começar?
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                {m.role === "assistant" && <AtlasAvatar size={28} />}
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#111111] text-white"
                      : "text-neutral-800"
                  }`}
                >
                  {m.role === "assistant" ? (
                    <>
                      <AtlasMessageText
                        content={m.content}
                        className="prose prose-sm max-w-none prose-p:my-1.5 prose-li:my-0.5 prose-headings:my-2"
                      />
                      {renderAtlasActions(m)}
                      {m.product_data?.memoria_atualizada && <p className="mt-2 text-[12px] text-neutral-400">Memória atualizada</p>}
                    </>
                  ) : (
                    <>
                      <FotosDaMensagem dados={m.product_data} />
                      {!soTemFoto(m) && <span className="whitespace-pre-wrap">{textoDaBolha(m.content)}</span>}
                    </>
                  )}
                </div>
              </div>
            ))}

            {isThinking && aoVivo?.texto && (
                <AtlasMessageText content={aoVivo.texto} className="prose prose-sm max-w-none prose-p:my-2 prose-li:my-0.5 prose-headings:my-2" />
              )}
              {isThinking && !(aoVivo?.texto && !aoVivo.ferramenta) && (
                <AtlasThinkingText className="text-[15px]" text={aoVivo?.ferramenta ?? undefined} />
              )}
          </div>
        </div>

        {/* Sem borda superior: a barra do chat encosta na conversa sem risco separando. */}
        <div className="bg-white px-4 sm:px-8 py-4">
          <form
            onSubmit={handleSubmit}
            {...fotos.eventos}
            className="mx-auto max-w-[760px] flex flex-wrap items-end gap-2 bg-white border border-neutral-200 rounded-2xl p-2.5 pl-4 shadow-[0_4px_16px_rgba(0,0,0,0.03)] focus-within:border-neutral-400 transition-colors"
          >
            <PreviasDasFotos fotos={fotos.fotos} aoRemover={fotos.remover} className="w-full py-1.5" />
            <AtlasAvatar size={24} />
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={1}
              placeholder="Pergunte ao Tilo…"
              className="flex-1 bg-transparent resize-none outline-none text-[14px] text-neutral-800 placeholder:text-neutral-400 max-h-[160px] py-1"
              disabled={isThinking}
            />
            <BotaoDeFoto
              aoEscolher={fotos.adicionar}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-neutral-600 transition-colors hover:bg-neutral-100"
            />
            <button
              type={isThinking ? "button" : "submit"}
              onClick={isThinking ? pararResposta : undefined}
              disabled={!isThinking && !podeMandar}
              className="h-9 w-9 rounded-xl bg-[#2563EB] text-white grid place-items-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1D4ED8] transition-colors"
              aria-label={isThinking ? "Parar resposta" : "Enviar"}
            >
              {isThinking ? <Square className="h-3 w-3" fill="currentColor" /> : <ArrowUp className="h-4 w-4" />}
            </button>
          </form>
        </div>
      </section>

      <VideoTutorialModal
        open={tutorialAberto}
        onClose={() => setTutorialAberto(false)}
        title={TUTORIAL_CONTA_VENDEDOR.title}
        description={TUTORIAL_CONTA_VENDEDOR.description}
        src={TUTORIAL_CONTA_VENDEDOR.src}
        aspectPadding={TUTORIAL_CONTA_VENDEDOR.aspectPadding}
      />
    </main>
  );
};

export default AtlasChatPage;
