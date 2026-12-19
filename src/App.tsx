import { Suspense, lazy, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import DashboardIntroSessionGuard from "@/components/DashboardIntroSessionGuard";
import MLReconnectModal from "@/components/dashboard/MLReconnectModal";
import MLPostConnectCheck from "@/components/dashboard/MLPostConnectCheck";
import PosPagamentoRetomada from "@/components/dashboard/PosPagamentoRetomada";
import { VeloToaster } from "@/components/ui/velo-toast";
import { VeloLoadingScreen } from "@/components/ui/velo-loading-screen";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProfileProvider } from "@/lib/profileContext";
import { captureOrigin } from "@/lib/signupFunnel";
import { rotaTemPixelTikTok, tiktokVisualizacao } from "@/lib/tiktokPixel";
import { medirMetaVelo } from "@/lib/veloMetaPixel";
import { capturarCliqueMeta } from "@/lib/veloMetaClique";
import { adotarVisitorIdDaUrl, registrarOrigemVisitante } from "@/lib/origemVisitante";
import AdminRoute from "@/components/AdminRoute";
import { AdminLayout } from "@/components/admin/AdminLayout";
import {
  AdminAiEscalationsPage,
  AdminAliExpressPage,
  AdminBotAutomationPage,
  AdminC7LinkPage,
  AdminC7WalletPage,
  AdminCommissionsPage,
  AdminDiagnosticsPage,
  AdminEvidencePage,
  AdminHelpCenterPage,
  AdminPanelPage,
  AdminRefundsPage,
  AdminSalesPage,
  AdminSupportPage,
  AdminTrackingPage,
  AdminUsersPage,
  AdminWorkHomePage,
  AdminWorkMeetingsPage,
  AdminWorkNotesPage,
  AdminWorkTasksPage,
  AdminWorkUpdatesPage,
} from "@/pages/admin/adminPages";
import ActivityTracker from "@/components/ActivityTracker";
import ProtectedRoute from "@/components/ProtectedRoute";
import { UpgradeModalProvider } from "@/components/PlansUpgradeModal";
import { ConfiguracoesEmModal, RotasComConfiguracoesEmModal } from "@/components/configuracoes/ConfiguracoesEmModal";
import { temIdeiaDaLanding } from "@/lib/ideiaDaLanding";
import { FUNIL_VENDER_ATIVO } from "@/lib/entradaDoFunil";

/*
  TourLab e AtlasChatProvider entram por lazy(): os dois só existem dentro do
  painel, mas eram importados no topo do App — ou seja, iam junto com o JavaScript
  que um visitante da landing precisa baixar antes de ver qualquer coisa.
  O TourLab ainda puxa o GuidedTour inteiro; o Tilo puxa o histórico de conversa.
  Nada disso tem uso em "/".
*/
const TourLab = lazy(() => import("@/pages/__TourLab"));
const AtlasChatProvider = lazy(() =>
  import("@/contexts/AtlasChatContext").then((m) => ({ default: m.AtlasChatProvider })),
);

const Index = lazy(() => import("./pages/Index"));
const NotFound = lazy(() => import("./pages/NotFound"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const VenderPage = lazy(() => import("./pages/VenderPage"));
const OAuthConsent = lazy(() => import("./pages/OAuthConsent"));
// Fluxo de cadastro/onboarding (StartChoicePage + telas /onboarding/*) removido.
const StoreProjectsPage = lazy(() => import("./pages/StoreProjectsPage"));
const GeneratedStoreEditorPage = lazy(() => import("./pages/GeneratedStoreEditorPage"));
// Loja criada pelo Tilo reabre como foi montada; os outros projetos vão para o editor.
const EditorDoProjeto = lazy(() => import("./pages/EditorDoProjeto"));
const StoreCatalogPage = lazy(() => import("./pages/StoreCatalogPage"));
const PreviewPage = lazy(() => import("./pages/PreviewPage"));
const PublicStorePage = lazy(() => import("./pages/PublicStorePage"));
const PublicStoreCatalogPage = lazy(() =>
  import("./pages/PublicStoreTemplateDispatcher").then((m) => ({ default: m.PublicStoreCatalogDispatcher })),
);
const PublicProductPage = lazy(() =>
  import("./pages/PublicStoreTemplateDispatcher").then((m) => ({ default: m.PublicProductDispatcher })),
);
const PublicStoreAccountPage = lazy(() =>
  import("./pages/PublicStoreTemplateDispatcher").then((m) => ({ default: m.PublicStoreAccountDispatcher })),
);
const SalesCartPage = lazy(() => import("./pages/public-sales/SalesCartPage"));
const SalesCheckoutPage = lazy(() => import("./pages/public-sales/SalesCheckoutPage"));
const SalesLoginPage = lazy(() => import("./pages/public-sales/SalesLoginPage"));
const SalesThankYouPage = lazy(() => import("./pages/public-sales/SalesThankYouPage"));
const BemVindoPage = lazy(() => import("./pages/BemVindoPage"));
// AuthEntryPage removed — all auth flows consolidated in LoginPage
// CadastroPage removed — progressive login flow handles both signup and login
const SetupPage = lazy(() => import("./pages/SetupPage"));
const AliExpressCallbackPage = lazy(() => import("./pages/AliExpressCallbackPage"));
const MercadoPagoCallbackPage = lazy(() => import("./pages/MercadoPagoCallbackPage"));
const RefCapturePage = lazy(() => import("./pages/RefCapturePage"));
const DashboardLayout = lazy(() => import("./components/dashboard/DashboardLayout"));
const CatalogPage = lazy(() => import("./pages/dashboard/CatalogPage"));
const CatalogoPage = lazy(() => import("./pages/dashboard/CatalogoPage"));
const CatalogoProductDetailPage = lazy(() => import("./pages/dashboard/CatalogoProductDetailPage"));
const TrendingProductsPage = lazy(() => import("./pages/dashboard/TrendingProductsPage"));
const AiProductPagesPage = lazy(() => import("./pages/dashboard/AiProductPagesPage"));
const AiProductPageCreatePendingPage = lazy(() =>
  import("./pages/dashboard/AiProductPagesPage").then((module) => ({ default: module.AiProductPageCreatePendingPage })),
);
const AiPageGeneratorPage = lazy(() => import("./pages/dashboard/AiPageGeneratorPage"));
const AiPagePreviewPage = lazy(() => import("./pages/dashboard/AiPagePreviewPage"));
const TemplatesPage = lazy(() => import("./pages/dashboard/ModelosPage"));
const OrdersPage = lazy(() => import("./pages/dashboard/OrdersPage"));
const NotificacoesPage = lazy(() => import("./pages/dashboard/NotificacoesPage"));
const OrderDetailPage = lazy(() => import("./pages/dashboard/OrderDetailPage"));
const PublicationsPage = lazy(() => import("./pages/dashboard/PublicationsPage"));
const ProductDetailPage = lazy(() => import("./pages/dashboard/ProductDetailPage"));
const ProdutosMLPage = lazy(() => import("./pages/dashboard/ProdutosMLPage"));
const ReportsPage = lazy(() => import("./pages/dashboard/ReportsPage"));
const ResultsPage = lazy(() => import("./pages/dashboard/ResultsPage"));
const SubscriptionCenterPage = lazy(() => import("./pages/dashboard/SubscriptionCenterPage"));
const DashboardInfoPage = lazy(() => import("./pages/dashboard/DashboardInfoPage"));
const SaldosPage = lazy(() => import("./pages/dashboard/SaldosPage"));
const TransacoesPage = lazy(() => import("./pages/dashboard/TransacoesPage"));
const ProductsPage = lazy(() => import("./pages/dashboard/ProductsPage"));
const PagamentosPage = lazy(() => import("./pages/dashboard/PagamentosPage"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const CriarVideoPage = lazy(() => import("./pages/dashboard/CriarVideoPage"));
const ChatFornecedoresPage = lazy(() => import("./pages/dashboard/ChatFornecedoresPage"));
const DocumentacaoComunidadePage = lazy(() => import("./pages/dashboard/DocumentacaoComunidadePage"));
const SugestoesPage = lazy(() => import("./pages/dashboard/SugestoesPage"));
const DashboardHomePage = lazy(() => import("./pages/dashboard/DashboardHomePage"));
const ProjetosPage = lazy(() => import("./pages/dashboard/ProjetosPage"));
const AtlasChatPage = lazy(() => import("./pages/dashboard/AtlasChatPage"));
const IntegracoesPage = lazy(() => import("./pages/dashboard/IntegracoesPage"));
const ConexoesPage = lazy(() => import("./pages/dashboard/ConexoesPage"));
const AdicionarLojaShopifyPage = lazy(() => import("./pages/dashboard/AdicionarLojaShopifyPage"));
const Docs = lazy(() => import("./pages/Docs"));
const TermsPage = lazy(() => import("./pages/TermsPage"));
const AssinaturaConfirmadaPage = lazy(() => import("./pages/AssinaturaConfirmadaPage"));
const TemplatePreviewPage = lazy(() => import("./pages/TemplatePreviewPage"));
const AvataresPage = lazy(() => import("./pages/dashboard/AvataresPage"));
const AiImagesPage = lazy(() => import("./pages/dashboard/AiImagesPage"));
const PersonagemVideoPage = lazy(() => import("./pages/dashboard/PersonagemVideoPage"));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage"));
const ClientesPage = lazy(() => import("./pages/dashboard/ClientesPage"));
const CommissionsPage = lazy(() => import("./pages/dashboard/CommissionsPage"));
const HelpCenterPage = lazy(() => import("./pages/HelpCenterPage"));
const RefundSupportPage = lazy(() => import("./pages/RefundSupportPage"));
const HelpCenterDashboardPage = lazy(() => import("./pages/dashboard/HelpCenterDashboardPage"));
const ReferralAcceptPage = lazy(() => import("./pages/ReferralAcceptPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/**
 * Liga o atributo que desliga o relevo dos botões nas telas de catálogo.
 *
 * Fica no <body> e é controlado pela rota porque as páginas de catálogo têm
 * vários contêineres de topo — marcar no corpo do documento pega todas de uma
 * vez, inclusive o catálogo público fora do dashboard.
 */
const CATALOG_ROUTES = ["/dashboard/catalogo", "/catalogo"];

const FlatButtonsOnCatalog = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const noCatalogo = CATALOG_ROUTES.some((rota) => pathname === rota || pathname.startsWith(`${rota}/`));
    if (noCatalogo) {
      document.body.dataset.veloFlatButtons = "true";
    } else {
      delete document.body.dataset.veloFlatButtons;
    }
  }, [pathname]);

  return null;
};

/*
  Anúncios da Velo no TikTok: guarda a origem do clique (UTMs e ttclid) e conta
  a visita só na landing e no cadastro. Lojas e páginas de venda dos sellers
  nunca carregam o pixel da Velo. "/auth" entra só na captura porque redireciona
  para /login e perderia os parâmetros do link.
*/
const MedicaoAnunciosTikTok = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    adotarVisitorIdDaUrl();
    if (pathname === "/auth" || rotaTemPixelTikTok(pathname)) captureOrigin();
    // Clique de anúncio da Meta (fbclid): em qualquer página, não só nas do pixel.
    capturarCliqueMeta();
    // Primeiro toque com UTM/fbclid vai para o banco, ligado ao visitor_id.
    registrarOrigemVisitante();
    if (rotaTemPixelTikTok(pathname)) tiktokVisualizacao();
    medirMetaVelo("PageView");
  }, [pathname]);

  return null;
};

// A tela cheia de "Carregando..." só faz sentido no primeiro carregamento do app.
// Nas trocas de página seguintes usamos um fallback invisível: o conteúdo antigo
// some e o novo entra com uma animação suave, sem loader piscando.
let appJaCarregou = false;

const RouteFallback = () => {
  if (appJaCarregou) return <div aria-hidden className="min-h-[1px] w-full" />;
  return <VeloLoadingScreen message="Carregando..." />;
};

const MarcarAppCarregado = () => {
  useEffect(() => {
    appJaCarregou = true;
  }, []);
  return null;
};


const DashboardShell = () => (
  <ProfileProvider>
    {/* O chat do Tilo vive acima das páginas: montado aqui, a conversa e o
        progresso do guia sobrevivem à troca de rota. */}
    <AtlasChatProvider>
      <DashboardLayout />
      {/* Configurações abrem como modal com moldura sobre a página do painel. */}
      <ConfiguracoesEmModal />
    </AtlasChatProvider>
  </ProfileProvider>
);

// Logo após entrar, no celular, o painel inicial abre direto o catálogo.
const DashboardIndexPosLogin = () => {
  // Veio da landing com uma ideia escrita: fica no Início, onde o chat do Tilo
  // abre centralizado já com ela (AtlasChatProvider, src/lib/ideiaDaLanding.ts).
  if (temIdeiaDaLanding()) return <DashboardHomePage />;
  let posLogin = false;
  try {
    posLogin = window.sessionStorage.getItem("velo_pos_login") === "1";
    if (posLogin) window.sessionStorage.removeItem("velo_pos_login");
  } catch { /* sem storage */ }
  if (posLogin && window.matchMedia("(max-width: 767px)").matches) {
    return <Navigate to="/dashboard/catalogo" replace />;
  }
  return <DashboardHomePage />;
};

const OpenPlansModalRoute = () => {
  const navigate = useNavigate();
  const upgradeModal = useUpgradeModal();

  useEffect(() => {
    upgradeModal.open();
    // Volta para a tela de onde veio (o modal fica por cima dela). Aberta direto
    // pelo link, sem histórico no app, cai no Início. O `idx` é do React Router;
    // `history.length` contava páginas de outros sites e levava para fora do app.
    const indice = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (indice > 0) {
      navigate(-1);
    } else {
      navigate("/dashboard", { replace: true });
    }
  }, [navigate, upgradeModal]);

  return null;
};



const MorePage = () => (
  <DashboardInfoPage
    title="Mais"
    description="Agrupe atalhos operacionais e modulos complementares sem poluir a navegacao principal."
    primaryAction="Personalizar atalhos"
    stats={[
      { label: "Atalhos fixados", value: "6", hint: "Disponiveis para o time" },
      { label: "Automacoes", value: "14", hint: "Fluxos ativos no workspace" },
      { label: "Integracoes extras", value: "9", hint: "Apps conectados ao dashboard" },
    ]}
    items={[
      { title: "Central de ajuda", subtitle: "Tutoriais e base de conhecimento da equipe", meta: "Sempre ativo", status: "ok" },
      { title: "Webhooks", subtitle: "2 eventos aguardando revisao", meta: "Integracao", status: "warning" },
      { title: "Campos personalizados", subtitle: "Estrutura pronta para novos modulos", meta: "Flexivel", status: "neutral" },
    ]}
    summary={[
      { label: "Equipe conectada", value: "12 usuarios" },
      { label: "Ultima automacao", value: "Hoje" },
      { label: "Ambiente", value: "Producao" },
    ]}
  />
);

const EntradaVender = () => {
  const { search, hash } = useLocation();
  return FUNIL_VENDER_ATIVO ? <VenderPage /> : <Navigate to={`/${search}${hash}`} replace />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <VeloToaster />
        <DashboardIntroSessionGuard />
        <BrowserRouter>
          <UpgradeModalProvider>
          <ActivityTracker />
          <FlatButtonsOnCatalog />
          <MedicaoAnunciosTikTok />
          <MarcarAppCarregado />
          <MLReconnectModal />
          <MLPostConnectCheck />
          <PosPagamentoRetomada />
          <Suspense fallback={<RouteFallback />}>

            <RotasComConfiguracoesEmModal>
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Navigate to="/login" replace />} />
              <Route path="/login" element={<LoginPage />} />
              {/* Funil suspenso: links antigos preservam a origem e abrem a landing padrão. */}
              <Route path="/vender" element={<EntradaVender />} />
              <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
              <Route path="/__tour-lab" element={<TourLab />} />
              {/* Fluxo de cadastro/onboarding removido — rotas antigas redirecionam ao dashboard. */}
              <Route path="/comecar" element={<Navigate to="/dashboard" replace />} />
              <Route path="/onboarding/*" element={<Navigate to="/dashboard" replace />} />
              <Route path="/minha-loja" element={<Navigate to="/dashboard/minha-loja" replace />} />
              <Route path="/minha-loja/editor" element={<ProtectedRoute><ProfileProvider><GeneratedStoreEditorPage /></ProfileProvider></ProtectedRoute>} />
              <Route path="/minha-loja/editor/:projectId" element={<ProtectedRoute><ProfileProvider><EditorDoProjeto /></ProfileProvider></ProtectedRoute>} />
              <Route path="/minha-loja/blocos/:projectId" element={<Navigate to="/dashboard/paginas-com-ia" replace />} />
              <Route path="/produto/editor" element={<Navigate to="/dashboard/paginas-com-ia" replace />} />
              <Route path="/velods/produto/editor" element={<Navigate to="/dashboard/paginas-com-ia" replace />} />

              <Route path="/catalogo" element={<StoreCatalogPage />} />
              {/* Cadastro tem endereço próprio: o botão principal da landing é para
                  quem ainda não tem conta, e cair na tela de login faz essa pessoa
                  pensar que precisa de uma conta para poder criar uma conta.
                  É a mesma LoginPage — ela abre direto no passo "criar conta". */}
              <Route path="/cadastro" element={<LoginPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/convite/:token" element={<ReferralAcceptPage />} />
              <Route path="/setup" element={<SetupPage />} />
              {/* Endereço antigo da Comunidade e Ajuda. Mantido como redirecionamento
                  porque circula em links e posts antigos. */}
              <Route path="/docs" element={<Navigate to="/dashboard/comunidade" replace />} />
              {/* Central de Ajuda pública: sem login, para quem chega pelo suporte ou por busca. */}
              <Route path="/ajuda" element={<HelpCenterPage />} />
              {/* Atendimento de reembolso com IA, aberto pelo link do artigo de reembolso. */}
              <Route path="/ajuda/reembolso" element={<RefundSupportPage />} />
              <Route path="/ajuda/:categorySlug" element={<HelpCenterPage />} />
              <Route path="/ajuda/:categorySlug/:articleSlug" element={<HelpCenterPage />} />
              <Route path="/termos-de-servico" element={<TermsPage />} />
              <Route path="/termos" element={<Navigate to="/termos-de-servico" replace />} />
              {/* Retorno da ValidaPay após pagamento aprovado. Pública: o
                  usuário volta do checkout externo, podendo não estar logado. */}
              <Route path="/assinatura/confirmada" element={<AssinaturaConfirmadaPage />} />
              {/* Só em dev: usada pelo script que gera as miniaturas dos modelos. */}
              {import.meta.env.DEV ? (
                <Route path="/__preview-template/:templateId" element={<TemplatePreviewPage />} />
              ) : null}
              <Route path="/politica-de-privacidade" element={<PrivacyPage />} />
              <Route path="/privacidade" element={<Navigate to="/politica-de-privacidade" replace />} />
              <Route path="/preview/:slug" element={<PublicStorePage />} />
              <Route path="/loja/:slug" element={<PublicStorePage />} />
              <Route path="/loja/:slug/catalogo" element={<PublicStoreCatalogPage />} />
              <Route path="/loja/:slug/produto/:productId" element={<PublicProductPage />} />
              <Route path="/loja/:slug/conta" element={<PublicStoreAccountPage />} />
              <Route path="/loja/:slug/carrinho" element={<SalesCartPage />} />
              <Route path="/loja/:slug/checkout" element={<SalesCheckoutPage />} />
              <Route path="/loja/:slug/obrigado" element={<SalesThankYouPage />} />
              <Route path="/loja/:slug/login" element={<SalesLoginPage />} />
              {/* Alias em inglês — URL pública padrão exibida ao dono da loja. */}
              <Route path="/store/:slug" element={<PublicStorePage />} />
              <Route path="/store/:slug/catalogo" element={<PublicStoreCatalogPage />} />
              <Route path="/store/:slug/produto/:productId" element={<PublicProductPage />} />
              <Route path="/store/:slug/conta" element={<PublicStoreAccountPage />} />
              <Route path="/store/:slug/carrinho" element={<SalesCartPage />} />
              <Route path="/store/:slug/checkout" element={<SalesCheckoutPage />} />
              <Route path="/store/:slug/obrigado" element={<SalesThankYouPage />} />
              <Route path="/store/:slug/login" element={<SalesLoginPage />} />

              <Route path="/preview/:slug/carrinho" element={<SalesCartPage />} />
              <Route path="/preview/:slug/checkout" element={<SalesCheckoutPage />} />
              <Route path="/preview/:slug/login" element={<SalesLoginPage />} />
              <Route path="/preview/:slug/obrigado" element={<SalesThankYouPage />} />
              <Route path="/minha-loja/fluxo" element={<Navigate to="/dashboard/paginas-com-ia" replace />} />
              <Route path="/bem-vindo" element={<ProtectedRoute><BemVindoPage /></ProtectedRoute>} />
              <Route path="/admin" element={<Navigate to="/admin/painel" replace />} />
              <Route path="/admin/dashboard" element={<Navigate to="/admin/painel" replace />} />
              <Route path="/admin/product-analytics" element={<Navigate to="/admin/painel" replace />} />
              <Route path="/admin/reporting" element={<Navigate to="/admin/painel" replace />} />
              <Route path="/admin/order-summary" element={<Navigate to="/admin/painel" replace />} />
              {/* Moldura do admin montada uma vez só; as abas trocam dentro dela. */}
              <Route element={<AdminRoute><AdminLayout /></AdminRoute>}>
                <Route path="/admin/painel" element={<AdminPanelPage />} />
                <Route path="/admin/usuarios" element={<AdminUsersPage />} />
                <Route path="/admin/comissoes" element={<AdminCommissionsPage />} />
                <Route path="/admin/suporte" element={<AdminSupportPage />} />
                <Route path="/admin/assistente-ia" element={<AdminAiEscalationsPage />} />
                <Route path="/admin/reembolsos" element={<AdminRefundsPage />} />
                <Route path="/admin/vendas" element={<AdminSalesPage />} />
                <Route path="/admin/evidencias" element={<AdminEvidencePage />} />
                <Route path="/admin/consulta" element={<AdminDiagnosticsPage />} />
                <Route path="/admin/rastreio" element={<AdminTrackingPage />} />
                <Route path="/admin/automacao-bot" element={<AdminBotAutomationPage />} />
                <Route path="/admin/central-de-ajuda" element={<AdminHelpCenterPage />} />
                <Route path="/admin/aliexpress" element={<AdminAliExpressPage />} />
                <Route path="/admin/catalogo-c7" element={<AdminC7LinkPage />} />
                <Route path="/admin/carteira-c7" element={<AdminC7WalletPage />} />
                <Route path="/admin/work" element={<AdminWorkHomePage />} />
                <Route path="/admin/work/tarefas" element={<AdminWorkTasksPage />} />
                <Route path="/admin/work/reunioes" element={<AdminWorkMeetingsPage />} />
                <Route path="/admin/work/atualizacoes" element={<AdminWorkUpdatesPage />} />
                <Route path="/admin/work/notas" element={<AdminWorkNotesPage />} />
              </Route>
              <Route path="/aliexpress/callback" element={<AliExpressCallbackPage />} />
              <Route path="/mercadopago/callback" element={<MercadoPagoCallbackPage />} />
              <Route path="/dashboard" element={<DashboardShell />}>
                <Route index element={<DashboardIndexPosLogin />} />
                <Route path="atlas" element={<AtlasChatPage />} />
                <Route path="atlas/:threadId" element={<AtlasChatPage />} />
                <Route path="avatares" element={<AvataresPage />} />
                {/* Endereço antigo da página de Avatares (era "TikTok"): links salvos continuam funcionando. */}
                <Route path="tiktok" element={<Navigate to="/dashboard/avatares" replace />} />
                <Route path="personagem-video" element={<PersonagemVideoPage />} />
                <Route path="catalogo" element={<CatalogoPage />} />
                <Route path="catalogo/:id" element={<CatalogoProductDetailPage />} />
                <Route path="produtos-em-alta" element={<TrendingProductsPage />} />
                <Route path="paginas-com-ia" element={<AiProductPagesPage />} />
                <Route path="paginas-com-ia/criar" element={<AiProductPageCreatePendingPage />} />
                <Route path="paginas-com-ia/gerar" element={<AiPageGeneratorPage />} />
                <Route path="paginas-com-ia/previa/:pageId" element={<AiPagePreviewPage />} />
                <Route path="modelos" element={<TemplatesPage />} />
                <Route path="produtos-ml" element={<ProdutosMLPage />} />
                <Route path="saldos" element={<SaldosPage />} />
                <Route path="transacoes" element={<TransacoesPage />} />
                <Route path="comissoes" element={<CommissionsPage />} />
                <Route path="pagamentos" element={<PagamentosPage />} />
                <Route path="planos" element={<OpenPlansModalRoute />} />
                {/* "Seu plano" virou o modal de planos (01/12/2026). */}
                <Route path="seu-plano" element={<OpenPlansModalRoute />} />
                <Route path="clientes" element={<ClientesPage />} />
                <Route path="produtos" element={<CatalogPage />} />
                <Route path="projetos" element={<ProjetosPage />} />
                <Route path="pedidos" element={<OrdersPage />} />
                <Route path="notificacoes" element={<NotificacoesPage />} />
                <Route path="orders/:id" element={<OrderDetailPage />} />
                <Route path="publicacoes" element={<PublicationsPage />} />
                <Route path="publicacoes/:id" element={<ProductDetailPage />} />
                <Route path="imagens-ia" element={<AiImagesPage />} />
                {/* Relatórios deu lugar às imagens com IA; o caminho antigo
                    redireciona para não quebrar link já salvo. */}
                <Route path="relatorios" element={<Navigate to="/dashboard/imagens-ia" replace />} />
                <Route path="resultados" element={<ResultsPage />} />
                <Route path="minha-conta" element={<div />} />
                <Route path="mais" element={<MorePage />} />
                <Route path="integracoes" element={<IntegracoesPage />} />
                {/* Integrações da conta (Mercado Livre…), fora das Configurações. */}
                <Route path="conexoes" element={<ConexoesPage />} />
                <Route path="integracoes/adicionar" element={<AdicionarLojaShopifyPage />} />
                {/* Nunca desenhada: /dashboard/configuracoes abre o modal por cima da
                    última página do painel (RotasComConfiguracoesEmModal). */}
                <Route path="configuracoes" element={null} />
                <Route path="configuracoes/central-da-assinatura" element={<SubscriptionCenterPage />} />
                <Route path="criar-video" element={<CriarVideoPage />} />
                <Route path="chat-fornecedores" element={<ChatFornecedoresPage />} />
                <Route path="cursos-ecommerce" element={<DocumentacaoComunidadePage />} />
                {/* Comunidade e Ajuda passou a viver dentro do painel: antes era
                    uma rota solta em /docs, com sidebar e tema próprios, e a
                    pessoa sentia que tinha saído da Velo. */}
                <Route path="comunidade" element={<Docs />} />
                <Route path="ajuda" element={<HelpCenterDashboardPage />} />
                <Route path="ajuda/:categorySlug" element={<HelpCenterDashboardPage />} />
                <Route path="ajuda/:categorySlug/:articleSlug" element={<HelpCenterDashboardPage />} />
                <Route path="sugestoes" element={<SugestoesPage />} />
                <Route path="minha-loja" element={<StoreProjectsPage />} />
              </Route>
              <Route path="/colecoes" element={<DashboardShell />}>
                <Route index element={<DashboardHomePage />} />
              </Route>
              <Route path="/checkout" element={<CheckoutPage />} />

              <Route path="/ref/:code" element={<RefCapturePage />} />
              <Route path="*" element={<NotFound />} />
            </RotasComConfiguracoesEmModal>
          </Suspense>
          </UpgradeModalProvider>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
