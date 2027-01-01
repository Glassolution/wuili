import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  ArrowDown01Icon,
  ArrowLeft02Icon,
  ArrowRight02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Globe02Icon,
  InformationCircleIcon,
  Link04Icon,
  LinkSquare02Icon,
  Loading03Icon,
  PackageIcon,
  PencilEdit02Icon,
  Store01Icon,
  Tick02Icon,
} from "hugeicons-react";
import AtlasAvatarIcon from "@/components/dashboard/AtlasAvatarIcon";
import { veloToast } from "@/components/ui/velo-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import UpgradeLimitModal from "@/components/UpgradeLimitModal";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import MLAccountVerificationModal from "@/components/dashboard/MLAccountVerificationModal";
import MlMissingInfoModal from "@/components/dashboard/MlMissingInfoModal";
import { PublishButton } from "@/components/dashboard/PublishButton";
// import { ManualCategoryDialog } from "@/components/dashboard/ManualCategoryDialog"; // removido a pedido
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { useStartMode } from "@/hooks/useStartMode";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import {
  getActiveStore,
  getStorePublishedCount,
  incrementStorePublishedCount,
} from "@/components/dashboard/FirstStoreOnboarding";
import {
  ErroDePublicacao,
  MULTIPLICADOR_SUGERIDO,
  REGRA_MARCA_NO_TITULO,
  gerarDescricaoComIa,
  gerarTituloVariadoComIa,
  inferProductBrand,
  inferStickerAlbumName,
  isStickerAlbumProduct,
  montarAtributosMl,
  montarCorpoDePublicacao,
  primeiraImagemDoProduto,
  publicarNoMercadoLivre,
  tituloInicialDoAnuncio,
  type ResultadoDaPublicacao,
  type ProdutoDoCatalogo,
} from "@/lib/publicacaoMercadoLivre";
import { getProductPricingEstimate } from "@/lib/productPricing";
import { trackMobileHomeEvent } from "@/lib/mobileHomeTracking";
import { clearProductImportDraft, readProductImportDraft, saveProductImportDraft } from "@/lib/productImportDraft";
import { salvarContextoDePlanos } from "@/lib/planosCheckoutContexto";
import { salvarRetornoMl } from "@/lib/mlOauthRetorno";
import { enfileirarPublicacaoPendente, tentarPublicarPendentesAgora } from "@/lib/publicacaoPendente";
import MLConnectPrepareModal from "@/components/dashboard/MLConnectPrepareModal";
import { lerRespostasDoQuiz } from "@/lib/perfilDoQuiz";
import SupplierOptionsPicker, { type EscolhaDeOpcao } from "@/components/dashboard/SupplierOptionsPicker";
import {
  listarOpcoesDaFornecedora,
  opcaoTemEstoque,
  validarOpcoesEscolhidas,
} from "../../../supabase/functions/_shared/supplierOptions";

/**
 * O tipo e as regras de publicação vivem em `@/lib/publicacaoMercadoLivre`: o
 * Tilo publica pelo chat com exatamente as mesmas, e duas cópias divergiriam.
 */
export type CatalogProduct = ProdutoDoCatalogo;

type Props = {
  open: boolean;
  onClose: () => void;
  product: CatalogProduct | null;
  /**
   * Se true, ao clicar em "Publicar produto" na etapa Revisão exibimos o
   * tutorial de verificação da conta do Mercado Livre em vez de publicar.
   * Deixe indefinido/false enquanto não houver um sinal real do backend
   * indicando conta não verificada / fora do modo vendedor.
   */
  mlAccountNeedsVerification?: boolean;
};

const MAX_TITLE_LENGTH = 60;

const formatBRL = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

// Campo de texto padrão do fluxo: cinza neutro, foco azul da Velo.
const CAMPO =
  "w-full rounded-xl border border-[#E5E5E5] bg-white px-4 text-[14.5px] text-[#0A0A0A] caret-[#2563EB] outline-none transition-colors placeholder:text-[#A3A3A3] hover:border-[#D4D4D4] focus:border-[#2563EB] focus:ring-4 focus:ring-[#2563EB]/10";

const BOTAO_PRINCIPAL =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#2563EB] pl-6 pr-5 text-[14px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.5)] transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none";

const TAXAS_DO_ML = [
  { nome: "Comissão do Mercado Livre", texto: "Um percentual sobre o preço de venda, que muda conforme a categoria e o tipo de anúncio." },
  { nome: "Taxa fixa", texto: "Cobrada em produtos de valor mais baixo." },
  { nome: "Frete", texto: "Em muitos casos quem paga é o vendedor." },
  { nome: "Impostos", texto: "Dependem da sua situação como vendedor." },
];

const STEPS = [
  { num: 1, label: "Detalhes" },
  { num: 2, label: "Conexão" },
  { num: 3, label: "Revisão" },
];

const ImportProductModal = ({ open, onClose, product, mlAccountNeedsVerification }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const upgradeModal = useUpgradeModal();
  const planLimits = usePlanLimits();
  const isStartMode = false;
  // O Go legado conserva sua permissão de publicação; só o plano gratuito
  // precisa pagar antes de ver a etapa de conexão.
  const needsPayment = planLimits.plan === "gratis";
  const paymentOpened = useRef(false);

  // Quem ainda não tem plano escolhe e paga primeiro. Depois do pagamento, a
  // retomada abre o mesmo produto e aí sim permite conectar o Mercado Livre.
  useEffect(() => {
    if (!open) { paymentOpened.current = false; return; }
    if (planLimits.loading || !needsPayment || !product || paymentOpened.current) return;
    paymentOpened.current = true;
    // Depois de pagar, PosPagamentoRetomada traz a pessoa de volta a este produto.
    salvarContextoDePlanos({ productId: product.id, title: product.title, image: null, sellPrice: 0, profit: 0 });
    onClose();
    upgradeModal.open({ defaultPlan: "base", origin: "product_import", productId: product.id });
  }, [open, planLimits.loading, needsPayment, product, onClose, upgradeModal]);

  const [step, setStep] = useState(1); // Start at step 1 (details)
  const [title, setTitle] = useState("");
  const [sellPrice, setSellPrice] = useState(0);
  const [visible, setVisible] = useState(false);
  const [isConnectedToML, setIsConnectedToML] = useState<boolean | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<{ permalink: string; item_id: string } | null>(null);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [mlVerifyModalOpen, setMlVerifyModalOpen] = useState(false);
  // Códigos crus do ML (ex.: "address_pending") quando a publicação é
  // bloqueada por cadastro incompleto — alimentam o modal que diz o que falta.
  const [mlMissingCodes, setMlMissingCodes] = useState<string[] | null>(null);
  const [checkingSeller, setCheckingSeller] = useState(false);
  const [prepareOpen, setPrepareOpen] = useState(false);
  // Resposta do onboarding: quem disse que ainda não tem conta de vendedor vê
  // o guia de criação antes de tentar conectar.
  const semContaDeVendedor = lerRespostasDoQuiz(user).mercadoLivre === "nao";
  const flowOpenedAt = useRef(Date.now());
  const stepOpenedAt = useRef(Date.now());
  const previousStep = useRef(1);
  const autoDescriptionAttempted = useRef(false);
  const autoTitleAttempted = useRef<Set<string>>(new Set());
  const restoredProductId = useRef<string | null>(null);
  // Estado do modal manual de categoria removido a pedido do usuário.

  /*
    Pricing engine. O multiplicador inicial é a sugestão da Velo: sai de uma constante
    porque a ficha do produto não mostra mais preço sugerido nem margem — a sugestão
    aparece aqui, e o número exibido tem que ser exatamente o que o slider já aplicou.
  */
  const [, setMultiplier] = useState(MULTIPLICADOR_SUGERIDO);

  // AI description
  const [description, setDescription] = useState("");
  const [generatingDesc, setGeneratingDesc] = useState(false);
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [albumName, setAlbumName] = useState("");
  const [saleFormat, setSaleFormat] = useState<"unit" | "kit">("unit");

  // Translation
  const [translating, setTranslating] = useState(false);
  const [translated, setTranslated] = useState(false);

  // Platforms (review step)
  const [platforms] = useState<{ ml: boolean; shopee: boolean; tiktok: boolean }>({
    ml: true,
    shopee: false,
    tiktok: false,
  });

  // Marca/Modelo — obrigatórios para publicar em várias categorias do ML.
  // São pré-preenchidos com o que veio do scraper (quando existir) e podem
  // ser editados pelo usuário na etapa de Revisão. Sem marca, o backend usa
  // "Genérica" como fallback; sem modelo, cai para uma versão curta do título.
  // A conexão só é consultada depois de confirmado o acesso pago.
  useEffect(() => {
    if (!user || !open || planLimits.loading || needsPayment) return;
    (async () => {
      const { data } = await supabase
        .from("user_integrations")
        .select("access_token")
        .eq("user_id", user.id)
        .eq("platform", "mercadolivre")
        .maybeSingle();
      setIsConnectedToML(!!data?.access_token);
    })();
  }, [user, open, planLimits.loading, needsPayment]);

  // Animate
  useEffect(() => {
    if (open) requestAnimationFrame(() => setVisible(true));
    else setVisible(false);
  }, [open]);

  // Cadastro de vendedor no Mercado Livre (modo vendedor + Mercado Envios +
  // endereço de retirada) é obrigatório para TODA conta antes de publicar.
  // Consultamos a fonte da verdade (ML /users/me via edge function), mas esta
  // função apenas informa: quem decide abrir o tutorial é o clique em publicar.
  // Abrir sozinho (ao montar, ou de novo ao fechar) prendia o usuário num laço
  // em que o modal reaparecia toda vez que ele clicava no X.
  // Retorna null quando a checagem não foi possível — aí vale o que o backend
  // sinalizou na última publicação (prop mlAccountNeedsVerification).
  const fetchSellerReady = useCallback(async (): Promise<boolean | null> => {
    if (!user) return null;
    try {
      const { data } = await supabase.functions.invoke("ml-seller-status");
      if (data?.connected && data?.canList === false) return false;
      return true;
    } catch {
      return null;
    }
  }, [user]);

  // Restaura o rascunho do produto ou inicia um novo fluxo.
  const [lastProductId, setLastProductId] = useState<string | null>(null);
  const precoRef = useRef<HTMLInputElement>(null);
  // Opções da fornecedora (tamanho, cor, capacidade...): o vendedor marca quais
  // vender e o preço de cada uma.
  const opcoesDoProduto = useMemo(
    () => listarOpcoesDaFornecedora(product?.variants, product?.cost_price ?? 0),
    [product?.variants, product?.cost_price],
  );
  const temOpcoes = opcoesDoProduto.length > 0;
  const [escolhas, setEscolhas] = useState<Record<string, EscolhaDeOpcao>>({});
  if (product && product.id !== lastProductId) {
    setLastProductId(product.id);
    const truncated = tituloInicialDoAnuncio(product.title);
    const pricing = getProductPricingEstimate(product.cost_price, product.suggested_price);
    const draft = user?.id ? readProductImportDraft(user.id, product.id) : null;
    setTitle(draft?.title ?? truncated);
    const restoredPrice = draft?.sellPrice ?? pricing.suggestedSalePrice;
    setMultiplier(product.cost_price > 0 ? restoredPrice / product.cost_price : MULTIPLICADOR_SUGERIDO);
    setSellPrice(restoredPrice);
    setEscolhas(Object.fromEntries(
      listarOpcoesDaFornecedora(product.variants, product.cost_price ?? 0).map((o) => [
        o.chave,
        { marcada: false, preco: getProductPricingEstimate(o.custo, 0).suggestedSalePrice },
      ]),
    ));
    setStep(draft ? Math.min(Math.max(draft.step, 1), 4) : 1);
    setPublishResult(null);
    setPublishing(false);
    setMlMissingCodes(null);
    setDescription(draft?.description ?? "");
    setTranslated(false);
    setBrand(draft?.brand ?? inferProductBrand(product, truncated));
    setModel(draft?.model ?? (product.model ?? "").trim());
    setAlbumName(draft?.albumName ?? inferStickerAlbumName(product, truncated));
    setSaleFormat(draft?.saleFormat ?? (product.title.toLowerCase().includes("kit") ? "kit" : "unit"));
    restoredProductId.current = product.id;
    autoDescriptionAttempted.current = Boolean(draft?.description);
  }

  const opcoesEscolhidas = useMemo(
    () => opcoesDoProduto
      .filter((o) => escolhas[o.chave]?.marcada)
      .map((o) => ({ chave: o.chave, preco: escolhas[o.chave].preco })),
    [escolhas, opcoesDoProduto],
  );
  const errosDasOpcoes = useMemo(
    () => (temOpcoes ? validarOpcoesEscolhidas(opcoesDoProduto, opcoesEscolhidas) : []),
    [opcoesDoProduto, opcoesEscolhidas, temOpcoes],
  );
  const opcaoPrincipal = temOpcoes
    ? opcoesDoProduto.find((o) => o.chave === opcoesEscolhidas[0]?.chave) ?? null
    : null;
  // Com opções, o anúncio principal usa o custo e o preço da primeira marcada.
  const costPrice = opcaoPrincipal ? opcaoPrincipal.custo : product?.cost_price ?? 0;
  useEffect(() => {
    if (temOpcoes && opcoesEscolhidas[0]) setSellPrice(opcoesEscolhidas[0].preco);
  }, [opcoesEscolhidas, temOpcoes]);
  const totalCost = costPrice;
  const suggestedPricing = getProductPricingEstimate(costPrice, product?.suggested_price);

  useEffect(() => {
    if (!open || !user?.id || !product?.id) return;
    flowOpenedAt.current = Date.now();
    stepOpenedAt.current = Date.now();
    trackMobileHomeEvent(user.id, "import_flow_open", { productId: product.id });
  }, [open, product?.id, user?.id]);

  useEffect(() => {
    if (!open || !user?.id || !product?.id) return;
    const elapsedMs = Date.now() - stepOpenedAt.current;
    trackMobileHomeEvent(user.id, "import_flow_step", { productId: product.id, detail: String(step), elapsedMs });
    previousStep.current = step;
    stepOpenedAt.current = Date.now();
  }, [open, product?.id, step, user?.id]);

  useEffect(() => {
    if (!open || !user?.id || !product?.id || restoredProductId.current !== product.id || step > 4) return;
    saveProductImportDraft(user.id, {
      productId: product.id, step, title, sellPrice, description, brand, model, albumName, saleFormat,
    });
  }, [albumName, brand, description, model, open, product?.id, saleFormat, sellPrice, step, title, user?.id]);

  const handlePriceChange = (val: string) => {
    if (val === "") {
      setSellPrice(0);
      return;
    }
    const numericVal = Number(val);
    if (!isNaN(numericVal)) {
      setSellPrice(numericVal);
      if (costPrice > 0) {
        const calculatedMult = numericVal / costPrice;
        const clampedMult = Math.min(Math.max(calculatedMult, 1.5), 5.0);
        setMultiplier(clampedMult);
      }
    }
  };

  const profit = useMemo(() => Math.round((sellPrice - totalCost) * 100) / 100, [sellPrice, totalCost]);
  const profitMargin = useMemo(
    () => (sellPrice > 0 ? Math.round(((sellPrice - totalCost) / sellPrice) * 100) : 0),
    [sellPrice, totalCost]
  );

  const img = product ? primeiraImagemDoProduto(product.images) : null;
  const stockQty = product?.stock_quantity ?? 0;
  const hasStock = stockQty > 0;
  const requiresStickerAttrs = isStickerAlbumProduct(product, title);
  const mlAttributes = montarAtributosMl({
    marca: brand,
    modelo: model,
    nomeDoAlbum: albumName,
    formatoDeVenda: saleFormat,
    exigeAtributosDeAlbum: requiresStickerAttrs,
  });

  // A descrição não é mais pré-preenchida com a descrição original do produto
  // (que vinha com HTML cru do fornecedor). O usuário gera uma descrição limpa
  // pelo botão "Gerar descrição com IA".

  const handleClose = () => {
    if (publishing) return;
    setMlMissingCodes(null);
    trackMobileHomeEvent(user?.id, "import_flow_exit", { productId: product?.id, detail: `step_${step}`, elapsedMs: Date.now() - flowOpenedAt.current });
    setVisible(false);
    setTimeout(onClose, 160);
  };

  // Antes de sair do app, uma tela curta explica o que vai acontecer e avisa
  // quem está dentro do navegador do Instagram/TikTok.
  const handleConnectML = () => {
    if (!user) return;
    trackMobileHomeEvent(user.id, "ml_prepare_open", { productId: product?.id, detail: `import_step_${step}` });
    setPrepareOpen(true);
  };

  const confirmarConexaoMl = async () => {
    if (!user) return;
    setPrepareOpen(false);
    try {
      trackMobileHomeEvent(user.id, "ml_connect_open", { productId: product?.id, detail: `import_step_${step}` });
      if (product) {
        salvarRetornoMl({ origem: "product_import", rota: `/dashboard/catalogo/${product.id}?publicar=1` });
      }
      await startMercadoLivreOAuth();
    } catch (err) {
      trackMobileHomeEvent(user.id, "import_flow_error", { productId: product?.id, detail: "connection_start" });
      veloToast.error("Não foi possível iniciar a conexão com o Mercado Livre. Tente de novo em instantes.");
      return;
    }
  };


  const handleTranslate = async () => {
    if (!product) return;
    setTranslating(true);
    const toastId = veloToast.loading("Traduzindo título...");
    try {
      const { data, error } = await supabase.functions.invoke("chat", {
        body: {
          messages: [{
            role: "user",
            content: `Você é um tradutor especialista em e-commerce brasileiro. Traduza o nome deste produto para português do Brasil, adaptando para linguagem de venda. Máximo ${MAX_TITLE_LENGTH} caracteres. ${REGRA_MARCA_NO_TITULO} Produto: "${product.title}". Responda APENAS com o título traduzido, sem aspas, sem explicação.`
          }]
        },
      });
      if (error) throw error;
      const text = data?.response || data?.choices?.[0]?.message?.content || "";
      if (typeof text === "string" && text.trim()) {
        const cleaned = text.trim().replace(/^["']|["']$/g, '');
        const truncated = tituloInicialDoAnuncio(cleaned);
        setTitle(truncated);
        setTranslated(true);
        veloToast.success("Título traduzido", { id: toastId });
      } else {
        veloToast.error("Não foi possível traduzir", { id: toastId });
      }
    } catch {
      veloToast.error("Erro ao traduzir", { id: toastId });
    } finally {
      setTranslating(false);
    }
  };

  const handleGenerateDescription = async () => {
    if (!product) return;
    setGeneratingDesc(true);
    const toastId = veloToast.loading("Gerando descrição com IA...");
    try {
      const texto = await gerarDescricaoComIa({
        titulo: title,
        categoria: product.category,
        preco: sellPrice,
      });
      setDescription(texto);
      veloToast.success("Descrição gerada", { id: toastId });
    } catch (e) {
      trackMobileHomeEvent(user?.id, "import_flow_error", { productId: product?.id, detail: "description_generation" });
      veloToast.error(e instanceof Error ? e.message : "Erro ao gerar descrição", { id: toastId });
    } finally {
      setGeneratingDesc(false);
    }
  };

  useEffect(() => {
    if (!open || planLimits.loading || needsPayment || step !== 3 || description.trim() || generatingDesc || autoDescriptionAttempted.current) return;
    autoDescriptionAttempted.current = true;
    void handleGenerateDescription();
  }, [description, generatingDesc, open, step, planLimits.loading, needsPayment]);

  // Sugere um nome diferente já no campo editável. Uma resposta atrasada nunca
  // sobrescreve uma restauração de rascunho nem algo que a pessoa digitou.
  useEffect(() => {
    if (!open || planLimits.loading || needsPayment || !product || !user?.id || autoTitleAttempted.current.has(product.id)) return;
    autoTitleAttempted.current.add(product.id);
    const draft = readProductImportDraft(user.id, product.id);
    const original = tituloInicialDoAnuncio(product.title);
    if (draft?.title && draft.title !== original) return;
    let active = true;
    void gerarTituloVariadoComIa({ titulo: original, categoria: product.category })
      .then((sugestao) => {
        if (active) setTitle((current) => current === original ? sugestao : current);
      })
      .catch((error) => console.warn("[titulo-anuncio] sugestão indisponível:", error));
    return () => { active = false; };
  }, [open, product, user?.id, planLimits.loading, needsPayment]);

  const trackError = (detail: string) => {
    trackMobileHomeEvent(user?.id, "import_flow_error", { productId: product?.id, detail });
  };

  const advanceTo = (nextStep: number) => {
    trackMobileHomeEvent(user?.id, "import_flow_advance", {
      productId: product?.id,
      detail: `${step}_to_${nextStep}`,
      elapsedMs: Date.now() - stepOpenedAt.current,
    });
    setStep(nextStep);
  };

  const validatePublish = (): boolean => {
    if (!title.trim()) return veloToast.error("Preencha o título"), false;
    if (title.length > MAX_TITLE_LENGTH) return veloToast.error(`Máximo ${MAX_TITLE_LENGTH} caracteres`), false;
    if (sellPrice <= 0) return veloToast.error("Defina um preço válido"), false;
    if (temOpcoes && errosDasOpcoes.length > 0) return veloToast.error(errosDasOpcoes[0]), false;
    if (sellPrice <= totalCost) return veloToast.error("Preço deve ser maior que o custo"), false;
    if (!platforms.ml && !platforms.shopee && !platforms.tiktok) return veloToast.error("Selecione ao menos uma plataforma"), false;
    if (platforms.ml && !isConnectedToML) return veloToast.error("Conecte sua conta do Mercado Livre"), false;
    if (!hasStock) return veloToast.error("Produto sem estoque"), false;
    if (platforms.ml && !brand.trim()) return veloToast.error("Informe a marca do produto"), false;
    if (platforms.ml && requiresStickerAttrs && !albumName.trim()) return veloToast.error("Informe o nome do álbum"), false;
    return true;
  };

  const handlePublish = async (
    override?: { categoryId?: string; sizeGridId?: string },
  ) => {
    if (!validatePublish() || !user) return;

    // Publicar no Mercado Livre não exige loja Velo — basta a conta ML conectada.
    const activeStore = getActiveStore();
    if (activeStore) {
      const publishedCount = getStorePublishedCount(activeStore.id);
      const productLimit = activeStore.productLimit ?? 30;
      if (publishedCount >= productLimit) {
        veloToast.error(`Limite de ${productLimit} produtos atingido nesta loja`);
        return;
      }
    }

    if (planLimits.loading) {
      veloToast.info("Verificando seu plano...");
      return;
    }

    if (!planLimits.canPublishProducts) {
      // Limite do Pro continua no modal de limite; plano grátis abre o modal
      // animado de planos (mesmo usado no restante do app).
      if (planLimits.plan === "pro" && planLimits.productLimitReached) {
        setUpgradeModalOpen(true);
      } else {
        upgradeModal.open({ defaultPlan: "base", origin: "product_import", productId: product.id });
      }
      return;
    }

    // Cada tentativa deve refletir apenas a resposta atual do Mercado Livre.
    setMlMissingCodes(null);
    setPublishing(true);
    // Não exibimos toast de carregamento: o próprio botão já comunica o estado.
    const toastId = `ml-publish-${Date.now()}`;
    try {
      let data: ResultadoDaPublicacao;
      try {
        data = await publicarNoMercadoLivre({
          produto: product,
          titulo: title,
          preco: sellPrice,
          descricao: description,
          marca: brand,
          modelo: model,
          atributos: mlAttributes,
          estoque: stockQty,
          override,
          opcoes: temOpcoes ? opcoesEscolhidas : undefined,
        });
      } catch (erro) {
        const codigo = erro instanceof ErroDePublicacao ? erro.codigo : undefined;

        // Categoria não pôde ser resolvida automaticamente → apenas informa o usuário.
        // (O modal manual foi removido a pedido: publicação no Mercado Livre está
        // temporariamente indisponível para produtos sem categoria confiável.)
        if (codigo === "CATEGORY_REQUIRES_MANUAL" || codigo === "CATEGORY_LOW_CONFIDENCE") {
          trackError(`publish:${codigo}`);
          veloToast.error(
            "Não foi possível publicar este produto no Mercado Livre no momento. Tente outro produto.",
            { id: toastId },
          );
          setPublishing(false);
          return;
        }

        // Conta do ML ainda não habilitada a vender. Como o pagamento vem antes
        // da ativação, o anúncio não se perde: guardamos pronto e ele sobe
        // sozinho assim que a conta for liberada.
        if (codigo === "ML_SELLER_CANNOT_LIST" || codigo === "ML_SHIPPING_NOT_ACCEPTED") {
          trackError("publish:ml_seller_cannot_list");
          veloToast.dismiss(toastId);
          trackMobileHomeEvent(user.id, "paid_without_seller", { productId: product.id, detail: "na_publicacao" });
          void enfileirarPublicacaoPendente({
            userId: user.id,
            productId: product.id,
            title: title.trim(),
            payload: montarCorpoDePublicacao({
              produto: product,
              titulo: title,
              preco: sellPrice,
              descricao: description,
              marca: brand,
              modelo: model,
              atributos: mlAttributes,
              estoque: stockQty,
              override,
              opcoes: temOpcoes ? opcoesEscolhidas : undefined,
            }),
          }).then((id) => {
            if (id) trackMobileHomeEvent(user.id, "pending_publication_queued", { productId: product.id });
          });
          if (erro instanceof ErroDePublicacao && erro.sellerCodes?.length) {
            setMlMissingCodes(erro.sellerCodes);
          } else {
            setMlVerifyModalOpen(true);
          }
          setPublishing(false);
          return;
        }

        trackError(codigo ? `publish:${codigo}` : "publish:known_error");
        veloToast.error(erro instanceof Error ? erro.message : "Não foi possível publicar. Confira os dados e tente novamente.", { id: toastId });
        setPublishing(false);
        return;
      }

      if (data.pendente) {
        veloToast.info(data.mensagem ?? 'Seu anúncio entrou na fila de publicação.', { id: toastId });
        trackMobileHomeEvent(user.id, 'pending_publication_queued', { productId: product.id });
        onClose();
        return;
      }
      // Publicou, mas o ML deixou sem Mercado Envios: mostra como ativar.
      setMlMissingCodes(data.aviso_envio ? ["mercadoenvios"] : null);
      setPublishResult({ permalink: data.permalink, item_id: data.item_id });
      trackMobileHomeEvent(user.id, "publish_result", { productId: product.id, detail: data.parcial ? "partial" : "success" });
      trackMobileHomeEvent(user.id, "import_flow_complete", { productId: product.id, detail: data.parcial ? "partial" : "success", elapsedMs: Date.now() - flowOpenedAt.current });
      clearProductImportDraft(user.id, product.id);
      setStep(5);
      if (activeStore) incrementStorePublishedCount(activeStore.id);

      // Publicação por variação (anúncios-irmãos): se alguma variação falhou,
      // não podemos dizer "publicado com sucesso" — mostramos o placar exato.
      const avisoDeVariacoes = data.mensagem;
      if (data.parcial) {
        veloToast.info(avisoDeVariacoes ?? "Algumas variações não foram publicadas.", { id: toastId });
      } else veloToast.success(avisoDeVariacoes ?? "Produto publicado com sucesso", {
        id: toastId,
        action: data.permalink ? { label: "Ver", onClick: () => window.open(data.permalink, "_blank", "noopener,noreferrer") } : undefined,
      });
      void planLimits.refreshUsage();
      if (data.permalink && !data.aviso_envio) window.open(data.permalink, "_blank", "noopener,noreferrer");
    } catch (err) {
      trackError("publish:unexpected");
      veloToast.error(err instanceof Error ? err.message : "Não foi possível publicar agora. Tente novamente.", { id: toastId });
    } finally {
      setPublishing(false);
    }
  };

  /**
   * Leva para a página de planos guardando o anúncio: o rascunho já é salvo a
   * cada mudança, e aqui guardamos também o resumo que a página de planos
   * mostra e o produto para onde a pessoa volta depois de pagar.
   */
  const irParaPaginaDePlanos = () => {
    if (!product) return;
    if (user?.id) {
      saveProductImportDraft(user.id, {
        productId: product.id,
        step: 3,
        title,
        sellPrice,
        description,
        brand,
        model,
        albumName,
        saleFormat,
      });
    }
    salvarContextoDePlanos({
      productId: product.id,
      title: title || product.title,
      image: img,
      sellPrice,
      profit,
    });
    trackMobileHomeEvent(user?.id, "import_flow_exit", { productId: product.id, detail: "para_planos" });
    onClose();
    upgradeModal.open({ defaultPlan: "base", origin: "product_import", productId: product.id });
  };

  const handleContinueFromReview = async () => {
    if (planLimits.loading) {
      veloToast.info("Verificando seu plano...");
      return;
    }

    if (!brand.trim()) {
      trackError("review:brand");
      veloToast.error("Informe a marca do produto (use 'Genérica' se não houver).");
      return;
    }

    if (!description.trim()) {
      trackError("review:description");
      veloToast.error("Confira a descrição ou toque em Gerar novamente antes de continuar.");
      return;
    }

    if (planLimits.canPublishProducts) {
      // Quem já paga publica direto. Se o Mercado Livre recusar por conta sem
      // perfil de vendedor, o próprio handlePublish guarda o anúncio e abre a
      // ajuda com texto e vídeo.
      void handlePublish();
      return;
    }

    // Quem ainda não assina vai para a página de planos, com o anúncio já
    // guardado. A conta de vendedor não bloqueia o caminho antes do pagamento:
    // a ajuda para ativar a conta acontece depois.
    irParaPaginaDePlanos();
  };

  // Não renderizar detalhes nem conexão enquanto o plano não foi confirmado.
  if (planLimits.loading || needsPayment) return null;
  if (!open && !visible) return null;
  if (!product) return null;

  const titleLength = title.length;
  const canAdvanceDetails = hasStock && !!title.trim() &&
    (temOpcoes ? errosDasOpcoes.length === 0 : sellPrice > totalCost);
  const canAdvanceConnection = isConnectedToML === true;
  const titleNeedsTranslation = /[\u3040-\u30ff\u3400-\u9fff]|\b(with|wireless|women|men|kids|portable|for|and)\b/i.test(title);
  const visibleSteps = STEPS;
  const startModeOffset = isStartMode ? 48 : 0;
  const reachedProProductLimit = planLimits.plan === "pro" && planLimits.productLimitReached;
  const publishUpgradeTitle = reachedProProductLimit
    ? "Limite do Pro atingido"
    : "Desbloqueie a operação completa";
  const publishUpgradeMessage = reachedProProductLimit
    ? "Você atingiu o limite de 300 produtos do plano Pro."
    : "O plano grátis é modo teste: você pode explorar o catálogo e conectar 1 marketplace, mas publicações reais exigem um plano operacional.";
  const publishUpgradeCta = reachedProProductLimit
    ? "Upgrade Business"
    : "Desbloquear operação completa";
  const publishUpgradeTargetPlan = reachedProProductLimit ? "business" : "pro";
  const publishUpgradeBenefits = reachedProProductLimit
    ? ["Produtos ilimitados", "Marketplaces ilimitados", "Agentes IA ilimitados", "Operação sem limites"]
    : ["Publicação automática", "Até 300 produtos publicados", "Monitoramento básico 24h", "Relatórios financeiros"];

  return createPortal(
    <div
      className="fixed left-0 right-0 bottom-0 z-[60] flex justify-end"
      // 100dvh (não 100vh): no iOS Safari o 100vh usa o viewport "grande" (com as
      // barras recolhidas), maior que a área visível, e empurrava o rodapé com o
      // botão de publicar para baixo da tela. O dvh acompanha a altura real visível.
      style={{ top: startModeOffset, height: `calc(100dvh - ${startModeOffset}px)` }}
    >
      {/* Overlay */}
      <div
        className={`absolute inset-0 bg-[#0A0A0A]/30 transition-opacity duration-150 ${
          visible ? "opacity-100" : "opacity-0"
        }`}
        onClick={handleClose}
      />

      {/*
        Drawer (22/12/2026, redesenho pedido pelo dono): fundo branco e cinzas
        neutros como a Início do painel, ícones Hugeicons Stroke Rounded e o Tilo
        aparecendo no preço sugerido, na descrição e no anúncio publicado.
      */}
      <div
        className={`import-drawer relative flex h-full w-full overflow-hidden md:w-[clamp(560px,62vw,780px)] bg-white shadow-[-16px_0_48px_-12px_rgba(10,10,10,0.18)] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] md:rounded-l-[28px] ${
          visible ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* ============== ESQUERDA — FLUXO ============== */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Cabeçalho + etapas */}
          <div className="border-b border-[#F0F0F0] px-5 pb-4 pt-5 sm:px-7 md:px-8 md:pb-5 md:pt-8">
            <div className="flex items-start justify-between gap-4">
              {/* O produto mora no cabeçalho desde que o drawer ficou estreito (22/12/2026):
                  custo, preço e sobra já aparecem na etapa, então a coluna da direita saiu. */}
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-[#F4F4F5] text-[#0A0A0A]">
                  {img ? <img src={img} alt="" className="h-full w-full object-contain" /> : <PackageIcon size={20} strokeWidth={1.6} />}
                </span>
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em] text-[#0A0A0A]">Importar produto</h2>
                  <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-[#737373]">
                    <span className="truncate">{product.title}</span>
                    <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${hasStock ? "bg-[#16A34A]" : "bg-[#DC2626]"}`} />
                    <span className="shrink-0">{hasStock ? `${stockQty} em estoque` : "Sem estoque"}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={handleClose}
                aria-label="Fechar"
                className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#737373] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A]"
              >
                <Cancel01Icon size={20} strokeWidth={1.6} />
              </button>
            </div>

            {/* Etapas */}
            {step < 5 && (
              <ol className="mobile-hide-scrollbar mt-6 flex items-center gap-2 overflow-x-auto pb-1 md:overflow-visible">
                {visibleSteps.map((s, i) => {
                  const active = step === s.num;
                  const done = step > s.num;
                  return (
                    <li key={s.num} className="flex shrink-0 items-center gap-2 md:flex-1 md:last:flex-initial">
                      <button
                        onClick={() => { if (done) setStep(s.num); }}
                        disabled={!done && !active}
                        aria-current={active ? "step" : undefined}
                        className={`flex h-9 items-center gap-2 rounded-full pl-1 text-[13.5px] ${active ? "pr-3.5" : "pr-1 sm:pr-3.5"} font-medium transition-colors ${
                          active
                            ? "bg-[#F4F4F5] text-[#0A0A0A]"
                            : done
                              ? "text-[#0A0A0A] hover:bg-[#F4F4F5]"
                              : "text-[#A3A3A3]"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums ${
                            active
                              ? "bg-[#2563EB] text-white"
                              : done
                                ? "bg-[#0A0A0A] text-white"
                                : "border border-[#E5E5E5] text-[#A3A3A3]"
                          }`}
                        >
                          {done ? <Tick02Icon size={14} strokeWidth={2.4} /> : s.num}
                        </span>
                        <span className={active ? "" : "hidden sm:inline"}>{s.label}</span>
                      </button>
                      {i < visibleSteps.length - 1 && (
                        <span className="relative h-px w-6 overflow-hidden bg-[#E5E5E5] md:w-auto md:flex-1" aria-hidden>
                          <span
                            className="absolute inset-y-0 left-0 bg-[#0A0A0A] transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                            style={{ width: done ? "100%" : "0%" }}
                          />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {/* Conteúdo — uma etapa por vez */}
          <div className="import-drawer__scroll min-h-0 flex-1 overflow-y-auto px-5 pt-6 sm:px-7 md:px-8 md:pt-8">
            {/* ETAPA 1 — Detalhes */}
            {step === 1 && (
              <div key="s2" className="step-fade space-y-8 pb-10">
                <div>
                  <h3 className="text-[20px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">Título e precificação</h3>
                  <p className="mt-1 text-[14px] text-[#737373]">Edite o título e defina seu preço de venda.</p>
                </div>

                {!hasStock && (
                  <div className="flex items-start gap-3 rounded-2xl bg-[#FEF2F2] px-4 py-3.5">
                    <InformationCircleIcon size={20} strokeWidth={1.6} className="mt-0.5 shrink-0 text-[#DC2626]" />
                    <div>
                      <p className="text-[14px] font-medium text-[#991B1B]">Produto sem estoque disponível</p>
                      <p className="mt-0.5 text-[13px] text-[#B91C1C]">Não é possível continuar com este produto.</p>
                    </div>
                  </div>
                )}

                {/* Título */}
                <div>
                  <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
                    <label htmlFor="import-titulo" className="text-[13.5px] font-medium text-[#404040]">Título do anúncio</label>
                    {titleNeedsTranslation && (
                      <button
                        onClick={handleTranslate}
                        disabled={translating}
                        className="flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[#404040] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A] disabled:opacity-50"
                      >
                        {translating ? <Loading03Icon size={15} className="animate-spin" /> : <Globe02Icon size={15} strokeWidth={1.6} />}
                        {translating ? "Traduzindo" : translated ? "Traduzir novamente" : "Traduzir para português"}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="import-titulo"
                      value={title}
                      onChange={(e) => { if (e.target.value.length <= MAX_TITLE_LENGTH) setTitle(e.target.value); }}
                      maxLength={MAX_TITLE_LENGTH}
                      className={`${CAMPO} h-12 pr-16 text-[15px]`}
                      placeholder="Digite o título"
                    />
                    <span
                      className={`pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[12px] tabular-nums ${
                        titleLength >= MAX_TITLE_LENGTH ? "text-[#DC2626]" : "text-[#737373]"
                      }`}
                    >
                      {titleLength}/{MAX_TITLE_LENGTH}
                    </span>
                  </div>
                </div>

                {/* Preço — custo → preço → sobra */}
                <div className="space-y-5">
                  <p className="text-[13.5px] font-medium text-[#404040]">Seu preço de venda</p>

                  {temOpcoes ? (
                    <SupplierOptionsPicker
                      opcoes={opcoesDoProduto}
                      escolhas={escolhas}
                      onChange={(chave, escolha) => setEscolhas((prev) => ({ ...prev, [chave]: escolha }))}
                      onMarcarTodas={() => setEscolhas((prev) => Object.fromEntries(
                        opcoesDoProduto.map((o) => [o.chave, { ...(prev[o.chave] ?? { preco: 0 }), marcada: opcaoTemEstoque(o) }]),
                      ))}
                    />
                  ) : (
                  <>
                  {/* A sugestão de preço vem na voz do Tilo. */}
                  <FalaDoTilo>
                    Este produto custa{" "}
                    <strong className="font-semibold text-[#0A0A0A]">{formatBRL(costPrice)}</strong> para você.{" "}
                    Eu sugiro vender por{" "}
                    <strong className="font-semibold text-[#0A0A0A]">{formatBRL(suggestedPricing.suggestedSalePrice)}</strong>
                    , mas quem decide o preço é você.
                  </FalaDoTilo>

                  {/*
                    Preço editável (22/12/2026, pedido do dono: "deixar claro que eu consigo
                    editar", depois "ficou grande e colado"): campo compacto com borda e lápis
                    à esquerda, a sobra ao lado como resultado, cada um com sua legenda.
                  */}
                  <div className="grid gap-x-6 gap-y-5 pt-2 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-start">
                    <div>
                      <label htmlFor="import-preco" className="mb-2 block text-[13px] text-[#525252]">
                        Por quanto você quer vender?
                      </label>
                      <div
                        onClick={() => precoRef.current?.focus()}
                        className="group flex h-12 cursor-text items-center gap-1.5 rounded-xl border border-[#D4D4D4] bg-white pl-3.5 pr-1.5 transition-colors hover:border-[#A3A3A3] focus-within:border-[#2563EB] focus-within:ring-4 focus-within:ring-[#2563EB]/10"
                      >
                        <span className="text-[15px] font-medium text-[#737373]">R$</span>
                        <input
                          ref={precoRef}
                          id="import-preco"
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0"
                          value={sellPrice || ""}
                          onChange={(e) => handlePriceChange(e.target.value)}
                          onFocus={(e) => e.currentTarget.select()}
                          className="min-w-0 flex-1 bg-transparent text-[19px] font-semibold text-[#0A0A0A] caret-[#2563EB] outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <span
                          aria-hidden
                          title="Editar preço"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#525252] transition-colors group-hover:bg-[#EFF6FF] group-hover:text-[#2563EB] group-focus-within:bg-[#EFF6FF] group-focus-within:text-[#2563EB]"
                        >
                          <PencilEdit02Icon size={17} strokeWidth={1.6} />
                        </span>
                      </div>
                      {Math.abs(sellPrice - suggestedPricing.suggestedSalePrice) > 0.009 && (
                        <button
                          type="button"
                          onClick={() => handlePriceChange(String(suggestedPricing.suggestedSalePrice))}
                          className="mt-1.5 min-h-8 text-[12.5px] font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                        >
                          Voltar ao sugerido ({formatBRL(suggestedPricing.suggestedSalePrice)})
                        </button>
                      )}
                    </div>

                    <div className="sm:border-l sm:border-[#EBEBEB] sm:pl-6">
                      <p className="mb-2 text-[13px] text-[#525252]">Sobra bruta estimada</p>
                      <p className="flex h-12 items-center gap-2">
                        <span className={`text-[19px] font-semibold tabular-nums ${profit > 0 ? "text-[#0A0A0A]" : "text-[#DC2626]"}`}>
                          {formatBRL(profit)}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[12px] font-medium tabular-nums ${profit > 0 ? "bg-[#F0FDF4] text-[#15803D]" : "bg-[#FEF2F2] text-[#B91C1C]"}`}>
                          {profitMargin}%
                        </span>
                      </p>
                      <p className="mt-1.5 text-[12.5px] leading-[1.45] text-[#737373]">Antes das taxas do Mercado Livre, frete e impostos.</p>
                    </div>
                  </div>
                  </>
                  )}

                  {/* Explicação honesta sobre taxas — fechada, para não pesar a etapa. */}
                  <details className="group rounded-2xl bg-[#F7F7F8] [&_summary::-webkit-details-marker]:hidden">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 text-[14px] font-medium text-[#0A0A0A]">
                      <InformationCircleIcon size={18} strokeWidth={1.6} className="shrink-0 text-[#737373]" />
                      O que ainda sai desse valor
                      <ArrowDown01Icon size={18} strokeWidth={1.6} className="ml-auto shrink-0 text-[#737373] transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <div className="px-4 pb-4 pl-[46px]">
                      <p className="text-[13.5px] leading-[1.55] text-[#525252]">
                        A Velo mostra uma estimativa bruta: preço de venda menos o que você paga pelo produto. Quando a venda acontece, o Mercado Livre ainda desconta:
                      </p>
                      <dl className="mt-3 divide-y divide-[#EBEBEB] text-[13.5px] leading-[1.5]">
                        {TAXAS_DO_ML.map((taxa) => (
                          <div key={taxa.nome} className="py-2.5">
                            <dt className="font-medium text-[#0A0A0A]">{taxa.nome}</dt>
                            <dd className="mt-0.5 text-[#525252]">{taxa.texto}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="mt-2 text-[13px] leading-[1.5] text-[#737373]">
                        Por isso o que entra no seu bolso é menor que o valor acima. Considere isso antes de definir um preço muito próximo do custo.
                      </p>
                    </div>
                  </details>
                </div>
              </div>
            )}

            {/* ETAPA 2 — Conexão */}
            {step === 2 && (
              <div key="s2-connect" className="step-fade space-y-6 pb-10">
                <div>
                  <h3 className="text-[20px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">Conecte onde o anúncio será publicado</h3>
                  <p className="mt-1 text-[14px] leading-[1.5] text-[#737373]">A Velo usa sua conta de vendedor do Mercado Livre para colocar o anúncio no ar.</p>
                </div>
                {isConnectedToML === null ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-[#F7F7F8] p-4 text-[14px] text-[#525252]">
                    <Loading03Icon size={20} className="animate-spin text-[#2563EB]" /> Verificando sua conta…
                  </div>
                ) : isConnectedToML ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-[#F0FDF4] p-4">
                    <CheckmarkCircle02Icon size={24} strokeWidth={1.6} className="shrink-0 text-[#16A34A]" />
                    <div>
                      <p className="text-[15px] font-semibold text-[#14532D]">Conta conectada</p>
                      <p className="mt-0.5 text-[13.5px] text-[#166534]">Tudo certo para revisar seu anúncio.</p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#E5E5E5] p-5">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F4F4F5] text-[#0A0A0A]">
                        <Link04Icon size={20} strokeWidth={1.6} />
                      </span>
                      <div>
                        <p className="text-[15px] font-semibold text-[#0A0A0A]">Conecte sua conta do Mercado Livre</p>
                        <p className="mt-1 text-[13.5px] leading-[1.5] text-[#737373]">
                          {semContaDeVendedor
                            ? "Pode conectar a conta que você já usa. Se ela ainda não estiver liberada para vender, a gente te ajuda a resolver depois — seu anúncio fica guardado."
                            : "Você voltará para este produto com título e preço preservados."}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleConnectML}
                      className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#2563EB] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      Conectar Mercado Livre
                      <ArrowRight02Icon size={18} strokeWidth={1.8} />
                    </button>
                    {semContaDeVendedor && (
                      <button
                        type="button"
                        onClick={() => setMlVerifyModalOpen(true)}
                        className="mt-2 min-h-12 w-full rounded-full px-5 text-[14px] font-medium text-[#404040] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A]"
                      >
                        Ainda não tenho conta no Mercado Livre
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ETAPA 3 — Revisão */}
            {step === 3 && (
              <div key="s3" className="step-fade space-y-8 pb-10">
                <div>
                  <h3 className="text-[20px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">Revisar anúncio</h3>
                  <p className="mt-1 text-[14px] text-[#737373]">Escolha onde publicar e finalize a descrição.</p>
                </div>

                {/* Prévia: como o anúncio vai aparecer */}
                <div className="flex gap-4 rounded-2xl bg-[#F7F7F8] p-4">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-white">
                    {img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-contain" /> : null}
                  </div>
                  <div className="min-w-0 py-0.5">
                    <p className="line-clamp-2 text-[14.5px] font-medium leading-snug text-[#0A0A0A]">{title}</p>
                    <p className="mt-1.5 text-[20px] font-semibold tracking-[-0.01em] text-[#0A0A0A] tabular-nums">{formatBRL(sellPrice)}</p>
                  </div>
                </div>

                {/* Onde vai aparecer — hoje a publicação é só no Mercado Livre */}
                <div>
                  <p className="mb-2 text-[13.5px] font-medium text-[#404040]">Onde seu anúncio vai aparecer</p>
                  <div className="flex items-center gap-3 rounded-2xl border border-[#E5E5E5] px-4 py-3.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FFF159] text-[#0A0A0A]">
                      <Store01Icon size={18} strokeWidth={1.6} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#0A0A0A]">Mercado Livre</p>
                      <p className="text-[12.5px] text-[#737373]">
                        {isConnectedToML ? "Conta conectada — tudo certo para publicar" : "Conta ainda não conectada"}
                      </p>
                    </div>
                    <CheckmarkCircle02Icon size={22} strokeWidth={1.6} className={`ml-auto shrink-0 ${isConnectedToML ? "text-[#16A34A]" : "text-[#D4D4D4]"}`} />
                  </div>
                </div>

                {/* Resumo */}
                <dl className="divide-y divide-[#F0F0F0] rounded-2xl border border-[#E5E5E5]">
                  <Row label="Título" value={title} />
                  <Row label="Plataforma" value="Mercado Livre" />
                  {temOpcoes ? (
                    opcoesEscolhidas.map((e) => {
                      const o = opcoesDoProduto.find((x) => x.chave === e.chave);
                      return (
                        <Row
                          key={e.chave}
                          label={o?.valor ?? e.chave}
                          value={`${formatBRL(e.preco)} · sobra ${formatBRL(Math.round((e.preco - (o?.custo ?? 0)) * 100) / 100)}`}
                        />
                      );
                    })
                  ) : (
                    <>
                      <Row label="Preço" value={formatBRL(sellPrice)} />
                      <Row label="Quantidade disponível para venda" value={`${stockQty} unidades`} />
                      <Row label="Sobra bruta estimada" value={formatBRL(profit)} strong />
                    </>
                  )}
                </dl>

                {/* Marca e atributos do Mercado Livre */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-[13.5px] font-medium text-[#404040]">Marca e atributos</p>
                    <span className="text-[12.5px] text-[#737373]">Exigido pelo Mercado Livre</span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Marca" aria-label="Marca" className={`${CAMPO} h-12`} />
                    <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Modelo (opcional)" aria-label="Modelo" className={`${CAMPO} h-12`} />
                  </div>
                  {requiresStickerAttrs && (
                    <div className="mt-2.5 grid gap-2.5 sm:grid-cols-[1fr_150px]">
                      <input value={albumName} onChange={(e) => setAlbumName(e.target.value)} placeholder="Nome do álbum" aria-label="Nome do álbum" className={`${CAMPO} h-12`} />
                      <select
                        value={saleFormat}
                        onChange={(e) => setSaleFormat(e.target.value === "kit" ? "kit" : "unit")}
                        aria-label="Formato de venda"
                        className={`${CAMPO} h-12`}
                      >
                        <option value="unit">Unidade</option>
                        <option value="kit">Kit</option>
                      </select>
                    </div>
                  )}
                  {!brand.trim() && (
                    <p className="mt-2 text-[12.5px] text-[#DC2626]">
                      Informe a marca antes de publicar. Se o produto não tem marca formal, use "Genérica".
                    </p>
                  )}
                </div>

                {/* Descrição — escrita pelo Tilo, a pessoa confere */}
                <div>
                  <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
                    <label htmlFor="import-descricao" className="text-[13.5px] font-medium text-[#404040]">Descrição do anúncio</label>
                    <button
                      onClick={handleGenerateDescription}
                      disabled={generatingDesc}
                      className="flex min-h-9 items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-[13px] font-medium text-[#404040] transition-colors hover:bg-[#F4F4F5] hover:text-[#0A0A0A] disabled:opacity-50"
                    >
                      <AtlasAvatarIcon size={22} animated={false} />
                      {generatingDesc ? "Escrevendo" : description.trim() ? "Reescrever com o Tilo" : "Escrever com o Tilo"}
                    </button>
                  </div>
                  {generatingDesc && !description.trim() ? (
                    <div className="rounded-2xl border border-[#E5E5E5] p-4">
                      <FalaDoTilo pensando>Estou escrevendo uma descrição para você conferir.</FalaDoTilo>
                    </div>
                  ) : (
                    <textarea
                      id="import-descricao"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Confira ou edite a descrição do anúncio"
                      rows={7}
                      className={`${CAMPO} resize-none py-3 leading-[1.55]`}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Publicado */}
            {step === 5 && publishResult && (
              <div key="s4" className="step-fade mx-auto flex max-w-[420px] flex-col items-center justify-center py-16 text-center">
                <span className="relative mb-6">
                  <AtlasAvatarIcon size={88} />
                  <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#16A34A] text-white ring-4 ring-white">
                    <Tick02Icon size={16} strokeWidth={2.6} />
                  </span>
                </span>
                <h3 className="text-[22px] font-semibold tracking-[-0.015em] text-[#0A0A0A]">Anúncio publicado</h3>
                <p className="mt-2 text-[14px] leading-[1.5] text-[#737373]">
                  Seu produto já está no Mercado Livre. ID: <span className="font-medium text-[#0A0A0A] tabular-nums">{publishResult.item_id}</span>
                </p>
                <a
                  href={publishResult.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-7 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#2563EB] px-6 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  Abrir no Mercado Livre
                  <LinkSquare02Icon size={17} strokeWidth={1.8} />
                </a>
              </div>
            )}
          </div>

          {/* Rodapé — permanece visível no celular, inclusive com o teclado aberto. */}
          <div
            className="flex shrink-0 items-center justify-end border-t border-[#F0F0F0] bg-white px-5 py-3 sm:px-7 md:px-8 md:py-4"
            style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
          >
            <div className="flex w-full items-center justify-end gap-2 md:w-auto">
              {step < 5 && (
                <button
                  onClick={handleClose}
                  disabled={publishing}
                  className={`h-11 rounded-full px-4 text-[14px] text-[#737373] transition-colors hover:text-[#0A0A0A] disabled:pointer-events-none disabled:opacity-40 ${step > 1 ? "hidden sm:block" : ""}`}
                >
                  Cancelar
                </button>
              )}
              {step > 1 && step < 5 && (
                <button
                  onClick={() => setStep(step - 1)}
                  disabled={publishing}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-[#E5E5E5] pl-3.5 pr-4 text-[14px] font-medium text-[#0A0A0A] transition-colors hover:bg-[#F4F4F5] disabled:pointer-events-none disabled:opacity-40"
                >
                  <ArrowLeft02Icon size={17} strokeWidth={1.8} />
                  Voltar
                </button>
              )}
              {step === 1 && (
                <button
                  onClick={() => {
                    if (!hasStock) return void (trackError("details:no_stock"), veloToast.error("Este produto está sem estoque. Escolha outro produto para publicar."));
                    if (!title.trim()) return void (trackError("details:title"), veloToast.error("Digite um título para continuar."));
                    if (temOpcoes && errosDasOpcoes.length > 0) return void (trackError("details:options"), veloToast.error(errosDasOpcoes[0]));
                    if (sellPrice <= totalCost) return void (trackError("details:price"), veloToast.error("Escolha um preço maior que o custo do produto."));
                    advanceTo(2);
                  }}
                  disabled={!canAdvanceDetails}
                  className={BOTAO_PRINCIPAL}
                >
                  Continuar para conexão
                  <ArrowRight02Icon size={18} strokeWidth={1.8} />
                </button>
              )}
              {step === 2 && (
                <button
                  onClick={() => {
                    if (!canAdvanceConnection) {
                      trackError("connection:not_connected");
                      veloToast.info("Conecte sua conta do Mercado Livre para continuar.");
                      return;
                    }
                    advanceTo(3);
                  }}
                  disabled={!canAdvanceConnection}
                  className={BOTAO_PRINCIPAL}
                >
                  {isConnectedToML === null ? "Verificando conta…" : "Continuar para revisão"}
                  <ArrowRight02Icon size={18} strokeWidth={1.8} />
                </button>
              )}
              {step === 3 && (
                <PublishButton
                  onClick={() => void handleContinueFromReview()}
                  loading={publishing || checkingSeller || generatingDesc}
                  loadingLabels={
                    publishing
                      ? ["Publicando…", "Criando anúncio…", "Finalizando…"]
                      : generatingDesc
                        ? ["Preparando descrição…"]
                        : ["Verificando conta…"]
                  }
                  label={planLimits.canPublishProducts ? "Publicar produto" : "Continuar para o plano"}
                />
              )}
              {step === 5 && (
                <button onClick={handleClose} className={BOTAO_PRINCIPAL}>
                  Concluir
                </button>
              )}
            </div>
          </div>
        </div>


      </div>

      <UpgradeLimitModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        title={publishUpgradeTitle}
        message={publishUpgradeMessage}
        cta={publishUpgradeCta}
        targetPlan={publishUpgradeTargetPlan}
        benefits={publishUpgradeBenefits}
      />

      <MLConnectPrepareModal
        open={prepareOpen}
        onClose={() => setPrepareOpen(false)}
        onConfirm={() => void confirmarConexaoMl()}
      />

      <MLAccountVerificationModal
        open={mlVerifyModalOpen}
        onClose={() => setMlVerifyModalOpen(false)}
        // Fechar e concluir apenas fecham. A conta é revalidada no próximo clique
        // em "Publicar produto" — rechecar aqui reabria o modal na sequência.
        onFinish={() => setMlVerifyModalOpen(false)}
        // "Já criei minha conta, verificar de novo" confirmou a conta: quem ainda
        // não tem plano segue para a etapa de plano, quem já tem publica.
        onVerified={() => {
          setMlVerifyModalOpen(false);
          if (user) trackMobileHomeEvent(user.id, "seller_ready_after_paid", { productId: product?.id });
          // Conta liberada: sobe o que estiver guardado e publica este anúncio.
          void tentarPublicarPendentesAgora();
          if (planLimits.canPublishProducts) void handlePublish();
          else if (isConnectedToML) irParaPaginaDePlanos();
        }}
      />

      <MlMissingInfoModal
        open={mlMissingCodes !== null}
        sellerCodes={mlMissingCodes ?? []}
        onClose={() => setMlMissingCodes(null)}
      />

      {/* ManualCategoryDialog removido: não exibir seletor de categoria manual. */}



      {/* Entrada de cada etapa + barra de rolagem e seleção no tom do painel. */}
      <style>{`
        .step-fade {
          animation: stepIn 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        @keyframes stepIn {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .step-fade { animation: none; }
        }
        .import-drawer ::selection { background: rgba(37, 99, 235, 0.18); }
        .import-drawer__scroll { scrollbar-width: thin; scrollbar-color: #E5E5E5 transparent; }
      `}</style>
    </div>
  , document.body);
};

/* ---------- Peças de apresentação ---------- */

/** Fala curta do Tilo dentro do fluxo: rosto do urso + texto, sem moldura de chat. */
const FalaDoTilo = ({ children, pensando = false }: { children: React.ReactNode; pensando?: boolean }) => (
  <div className="flex items-start gap-3">
    <AtlasAvatarIcon size={36} animated={pensando} className="mt-0.5" />
    <div className="min-w-0 rounded-2xl rounded-tl-md bg-[#F7F7F8] px-4 py-3">
      <p className="text-[12px] font-semibold text-[#0A0A0A]">Tilo</p>
      <p className={`mt-0.5 text-[14px] leading-[1.55] text-[#525252] ${pensando ? "animate-pulse" : ""}`}>{children}</p>
    </div>
  </div>
);

const Row = ({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) => (
  <div className="flex items-center justify-between gap-4 px-4 py-3">
    <dt className="min-w-0 text-[13.5px] text-[#737373]">{label}</dt>
    <dd className={`max-w-[60%] shrink-0 truncate text-right text-[14px] tabular-nums ${strong ? "font-semibold text-[#0A0A0A]" : "text-[#0A0A0A]"}`}>
      {value}
    </dd>
  </div>
);

export default ImportProductModal;
