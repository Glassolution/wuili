import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  Brain,
  Headphones,
  Image,
  Info,
  Layers,
  MessageSquare,
  Package,
  RefreshCw,
  Sparkles,
  Store,
  ArrowLeft,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { usePlan } from "@/hooks/usePlan";
import { monthlyRenewalDisclosure } from "../../../supabase/functions/_shared/monthlyRenewal";
import { getPlanCardAction } from "@/lib/planCardAction";
import { PLAN_LIMITS } from "@/lib/planLimits";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";

type PlanFeature = { icon: LucideIcon; text: string };
type BillingCycle = "monthly" | "annual";

type IconeDoPlano = (props: { className?: string }) => JSX.Element;

type PlanCard = {
  id: VeloPaidPlanId;
  name: string;
  icon: IconeDoPlano;
  /** Cor do plano no destaque: degradê da moldura e texto da faixa. */
  moldura: string;
  corDaFaixa: string;
  /** Texto da faixa do destaque (o "Ideal for…" da referência). */
  faixa: string;
  description: string;
  /** Título da lista. "Tudo do X, mais" só porque os limites do servidor
   *  (_shared/plan-limits.ts) só crescem de Base → Pro → Business. */
  listTitle: string;
  features: PlanFeature[];
};

/*
  Ícones cheios no modelo da referência "Core/Advanced" (30/11/2026): raio azul
  solto (Base), chama rosa-roxa vazada (Pro) e diamante preto
  (Business). Cada plano tem a sua cor, que também pinta a moldura do destaque.
*/
// Raio largo e inclinado, com pontas firmes, como o do "Core" da referência.
const IconeRaio: IconeDoPlano = ({ className }) => (
  <svg viewBox="0 0 256 256" className={className} aria-hidden="true">
    <path
      fill="#2563EB"
      d="M215.8 118.2 103.8 238.2a8 8 0 0 1-13.6-7.3l14.7-73.3-57.7-21.7a8 8 0 0 1-3-13l112-120a8 8 0 0 1 13.6 7.3l-14.7 73.4 57.6 21.6a8 8 0 0 1 3 13Z"
    />
  </svg>
);

// Chama cheia em degradê rosa → roxo com uma chama menor vazada no meio, como
// o ícone do "Advanced" da referência (sem círculo em volta).
const IconeChama: IconeDoPlano = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="velo-plano-pro-chama" x1="5" y1="3" x2="19" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#F43F9E" />
        <stop offset="1" stopColor="#A33BE8" />
      </linearGradient>
    </defs>
    <path
      fill="url(#velo-plano-pro-chama)"
      fillRule="evenodd"
      d="M11.2 1.6c.2-.4.7-.5 1-.2 1.9 1.7 3.4 3.6 4.4 5.5.3-.6.5-1.3.6-2 .1-.5.6-.7 1-.4 1.9 1.6 3.3 4.4 3.3 7.4 0 5.4-4.3 9.6-9.5 9.6S2.5 17.3 2.5 12c0-2.9 1.3-5.3 3.1-7.2.4-.4 1-.2 1.1.3.2.9.6 1.7 1.2 2.4.5-2.3 1.8-4.2 3.3-5.9Z M12 21c2.2 0 3.9-1.7 3.9-3.8 0-1.8-1-3.2-2.4-4.6-.3-.3-.7-.2-.9.2-.2.5-.5.9-.9 1.2-.2-1-.7-2-1.4-2.7-.3-.3-.8-.2-.9.2-.6 1.4-1.8 2.6-1.8 4.7 0 2.1 1.8 4.8 4.4 4.8Z"
    />
  </svg>
);

// Diamante preto cheio com as facetas vazadas em branco (Business, 30/11/2026;
// substituiu a coroa a pedido do dono). Mesmo estilo da chama: cheio com recorte.
const IconeDiamante: IconeDoPlano = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M6.6 3.2c.2-.3.5-.4.8-.4h9.2c.3 0 .6.1.8.4l4.2 5c.3.4.3.9 0 1.3l-8.8 11.1c-.4.5-1.2.5-1.6 0L2.4 9.5c-.3-.4-.3-.9 0-1.3l4.2-5Z"
      fill="#111827"
    />
    <path
      d="M2.9 8.7h18.2M9.6 3.2 8.1 8.7 12 19.6M14.4 3.2l1.5 5.5L12 19.6"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth={1.15}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const base = PLAN_LIMITS.base;
const pro = PLAN_LIMITS.pro;
const business = PLAN_LIMITS.business;

const PLANS: PlanCard[] = [
  {
    id: "base",
    name: "Base",
    icon: IconeRaio,
    moldura: "bg-[linear-gradient(180deg,#D3DCFC_0%,#DFE6FD_40%,#E9EEFE_100%)]",
    corDaFaixa: "text-[#2F45C5]",
    faixa: "Ideal para quem está começando",
    description: "Para começar a publicar e vender no Mercado Livre.",
    listTitle: "O que está incluso:",
    features: [
      { icon: Zap, text: `Até ${base.products} anúncios ativos e ${base.productsPerMonth} publicações por mês` },
      { icon: Store, text: `${base.marketplaces} marketplace conectado` },
      { icon: Sparkles, text: `${base.salesPages} página de vendas gerada por IA` },
      { icon: Image, text: `${base.aiImagesPerMonth} imagens com IA por mês` },
      { icon: MessageSquare, text: `${base.aiCharacters} avatares · ${base.atlasMessagesPerDay} mensagens por dia com o Tilo` },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    icon: IconeChama,
    moldura: "bg-[linear-gradient(180deg,#FBD0E8_0%,#FCDDEF_40%,#FDEAF5_100%)]",
    corDaFaixa: "text-[#BE185D]",
    faixa: "Mais escolhido",
    description: "Mais volume e automação para publicar com agilidade.",
    listTitle: "Tudo do Base, mais:",
    features: [
      { icon: Package, text: `Até ${pro.products} anúncios ativos e ${pro.productsPerMonth} publicações por mês` },
      { icon: RefreshCw, text: "Publicação em lote, variações e sincronização automática" },
      { icon: Store, text: `Até ${pro.marketplaces} marketplaces conectados` },
      { icon: Layers, text: `${pro.salesPages} páginas de venda e ${pro.stores} lojas com IA` },
      { icon: Image, text: `${pro.aiCharacters} avatares, ${pro.aiImagesPerMonth} imagens, ${pro.aiVideosPerMonth} vídeos e ${pro.atlasMessagesPerDay} mensagens/dia` },
      { icon: Headphones, text: "Suporte prioritário" },
    ],
  },
  {
    id: "business",
    name: "Business",
    icon: IconeDiamante,
    moldura: "bg-[linear-gradient(180deg,#D4D6DC_0%,#E1E3E8_40%,#ECEDF0_100%)]",
    corDaFaixa: "text-[#111827]",
    faixa: "Ideal para operações em escala",
    description: "Capacidade ilimitada para operações em escala.",
    listTitle: "Tudo do Pro, mais:",
    features: [
      { icon: Zap, text: "Anúncios e publicações ilimitados" },
      { icon: Store, text: "Marketplaces, páginas de venda e lojas ilimitados" },
      { icon: Image, text: `${business.aiImagesPerMonth} imagens, ${business.aiVideosPerMonth} vídeos e ${business.aiCharacters} avatares de IA` },
      { icon: MessageSquare, text: `${business.atlasMessagesPerDay} mensagens por dia com o Tilo` },
      { icon: Brain, text: "IA estratégica avançada e analytics premium" },
      { icon: Headphones, text: "Suporte dedicado" },
    ],
  },
];

/** Balão de conversa cheio, com três pontos, como o ícone do botão da referência. */
const IconeBalao = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 18 18" className={className} aria-hidden="true" shapeRendering="geometricPrecision">
    <path
      d="M9 1.75c4.06 0 7.25 2.9 7.25 6.55S13.06 14.85 9 14.85c-.92 0-1.8-.15-2.6-.43l-2.95 1.27a.6.6 0 0 1-.82-.7l.68-2.37C2.33 11.5 1.75 9.95 1.75 8.3 1.75 4.65 4.94 1.75 9 1.75Z"
      fill="#FFFFFF"
    />
    <circle cx="5.9" cy="8.3" r="1.15" fill="#1E3A8A" />
    <circle cx="9" cy="8.3" r="1.15" fill="#1E3A8A" />
    <circle cx="12.1" cy="8.3" r="1.15" fill="#1E3A8A" />
  </svg>
);

const MeuPlanoPage = () => {
  const navigate = useNavigate();
  const upgradeModal = useUpgradeModal();
  const { plan: planoAtual, loading } = usePlan();
  const planoComparado = planoAtual === "go" ? "base" : planoAtual;
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [desktopMode, setDesktopMode] = useState(false);
  const [hoveredPlan, setHoveredPlan] = useState<VeloPaidPlanId | null>(null);
  const [focusedPlan, setFocusedPlan] = useState<VeloPaidPlanId | null>(null);
  const [lastHighlightInput, setLastHighlightInput] = useState<"hover" | "focus" | null>(null);
  // Só o mensal tem contratação; o anual é recusado pelo validapay-checkout.
  const disclosure = cycle === "monthly" ? monthlyRenewalDisclosure("monthly") : null;
  const annualUnavailable = cycle === "annual";
  // Desktop (30/11/2026, pedido do dono): a moldura com a faixa só aparece no
  // card sob o cursor (ou com foco de teclado); sem isso, nenhum card fica
  // destacado. No celular não há hover, então o Pro continua destacado.
  const activeHighlight: VeloPaidPlanId | null = !desktopMode
    ? "pro"
    : lastHighlightInput === "hover"
      ? (hoveredPlan ?? focusedPlan)
      : lastHighlightInput === "focus"
        ? (focusedPlan ?? hoveredPlan)
        : null;

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const syncViewport = () => {
      setDesktopMode(media.matches);
      if (!media.matches) {
        setHoveredPlan(null);
        setFocusedPlan(null);
        setLastHighlightInput(null);
      }
    };
    syncViewport();
    media.addEventListener("change", syncViewport);
    return () => media.removeEventListener("change", syncViewport);
  }, []);

  // Entrada limpa (30/11/2026): o fundo aparece num fade curto e o conteúdo
  // sobe 10px; os cards vêm em sequência curta. A página vai por portal para o
  // <body> porque o bloco de troca de página do painel anima com translateY, e
  // transform prende o `fixed` dentro da moldura — era o "pulo" da entrada.
  const semMovimento = useReducedMotion();
  const suave = [0.22, 1, 0.36, 1] as const;
  const subir = (atraso: number) => ({
    initial: { opacity: 0, y: semMovimento ? 0 : 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: semMovimento ? 0.15 : 0.42, delay: semMovimento ? 0 : atraso, ease: suave },
  });

  return createPortal(
    <motion.main
      // Botões chapados como na referência: desliga o acabamento global "Pilot"
      // (brilho, sombra e o pulinho de 1px no hover, em index.css). O pulinho
      // tirava o botão de baixo do cursor e o destaque ficava piscando.
      data-velo-flat-buttons=""
      className="fixed inset-0 z-[80] overflow-y-auto bg-[#F8FAFF] text-[#111827]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      {/* Seta de voltar no canto superior esquerdo (30/11/2026, pedido do dono;
          substituiu o X da direita). Volta para a tela anterior; aberta direto
          pelo link, sem histórico no app, vai para o Início. */}
      <button
        type="button"
        onClick={() => {
          const indice = (window.history.state as { idx?: number } | null)?.idx ?? 0;
          if (indice > 0) navigate(-1);
          else navigate("/dashboard", { replace: true });
        }}
        aria-label="Voltar"
        title="Voltar"
        className="absolute left-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full text-[#0F172A] transition hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 sm:left-7 sm:top-6"
      >
        <ArrowLeft className="h-[22px] w-[22px]" strokeWidth={2} aria-hidden="true" />
      </button>

      <div className="velo-fonte-inter mx-auto w-full max-w-[1160px] px-5 pb-14 pt-16 sm:px-8 sm:pt-[74px]">
        <motion.header className="mx-auto max-w-[720px] text-center" {...subir(0.04)}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[#2563EB]">Planos Velo</p>
          <h1 className="velo-titulo mt-2.5 text-[30px] font-semibold leading-tight tracking-[-0.035em] text-[#142B52] sm:text-[38px]">
            Um plano para cada etapa da sua loja
          </h1>
          <p className="mx-auto mt-2.5 max-w-[560px] text-[14px] leading-6 text-[#64748B]">
            Compare os recursos e escolha como quer crescer com a Velo.
          </p>

          <div className="mt-5 inline-flex rounded-full border border-[#DCE3F0] bg-[#EDF2FA] p-1" role="group" aria-label="Período de cobrança">
            {(["monthly", "annual"] as const).map((option) => {
              const selected = cycle === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCycle(option)}
                  className={`min-w-[104px] rounded-full px-5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${selected ? "bg-white text-[#142B52] shadow-[0_1px_4px_rgba(15,23,42,0.12)]" : "text-[#64748B] hover:text-[#142B52]"}`}
                >
                  {option === "monthly" ? "Mensal" : "Anual"}
                </button>
              );
            })}
          </div>
          {annualUnavailable && (
            <div className="mx-auto mt-3 flex max-w-[560px] items-start justify-center gap-2 rounded-xl border border-[#D8E5FA] bg-[#F3F7FF] px-4 py-2.5 text-left text-[12px] leading-5 text-[#405576]" role="status">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
              <p>A cobrança anual ainda não está disponível para contratação. Os valores abaixo são o total por ano cadastrado no sistema e nenhuma assinatura anual é iniciada por aqui.</p>
            </div>
          )}
        </motion.header>

        <section aria-label={`Planos ${cycle === "annual" ? "anuais" : "mensais"} da Velo`} className="mx-auto mt-8 grid max-w-[1080px] items-stretch gap-4 lg:grid-cols-3 lg:gap-5">
          {PLANS.map((plano, indice) => {
            const atual = !loading && planoComparado === plano.id;
            const destaque = activeHighlight === plano.id;
            const acao = getPlanCardAction(planoComparado as "gratis" | VeloPaidPlanId, plano.id, { loading, unavailable: annualUnavailable });
            const preco = VELO_PLAN_PRICES[plano.id][cycle];
            const botaoCheio = destaque && !acao.disabled;
            const mostrarAviso = !acao.disabled && disclosure;

            return (
              <motion.div key={plano.id} className="h-full" {...subir(0.1 + indice * 0.05)}>
              {/* Moldura do destaque (referência "Core/Advanced"): azul-claro em volta do
                  card com uma faixa no topo. Todos os cards reservam a faixa para que
                  preço, botão e lista fiquem na mesma altura. */}
              <div
                data-plan-card={plano.id}
                data-destaque={destaque ? "sim" : undefined}
                className="relative isolate flex h-full flex-col rounded-[26px] px-[6px] pb-[6px]"
              >
                {/* Fundo do destaque como camada própria: o degradê lavanda-azul da
                    referência não anima com background-color, então a camada entra
                    e sai por opacidade. */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 -z-10 rounded-[26px] ${plano.moldura} origin-center transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:duration-200 ${destaque ? "scale-100 opacity-100" : "scale-[0.965] opacity-0 motion-reduce:scale-100"}`}
                />
                <div className="flex h-9 shrink-0 items-center justify-center">
                  <span className={`text-[12px] font-medium tracking-[-0.005em] ${plano.corDaFaixa} transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity ${destaque ? "translate-y-0 opacity-100 delay-75" : "translate-y-1 opacity-0 delay-0 motion-reduce:translate-y-0"}`}>
                    {plano.faixa}
                  </span>
                </div>
                <article
                  className={`flex flex-1 flex-col rounded-[20px] border bg-white px-6 pb-6 pt-6 transition-[border-color,box-shadow] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${destaque ? "border-transparent shadow-none" : "border-[#E3E7EE] shadow-[0_0_0_rgba(15,23,42,0)] hover:border-[#D2D9E4] hover:shadow-[0_14px_32px_-20px_rgba(15,23,42,0.22)]"}`}
                >
                  <div className="flex min-h-[28px] items-center justify-between gap-3">
                    <h2 className="flex min-w-0 items-center gap-2.5 text-[20px] font-semibold leading-7 tracking-[-0.02em] text-[#0F172A]">
                      <plano.icon className={`h-5 w-5 shrink-0 transition-transform duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${destaque ? "scale-[1.1]" : "scale-100"}`} />
                      {plano.name}
                    </h2>
                    {atual && <span className="shrink-0 rounded-full border border-[#DCE3EE] px-2.5 py-[3px] text-[11px] font-medium text-[#64748B]">Seu plano</span>}
                  </div>
                  <p className="mt-2 min-h-[40px] text-[13.5px] leading-5 text-[#64748B]">{plano.description}</p>

                  <div className="mt-5 border-t border-[#EEF1F5]" />
                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-[38px] font-semibold leading-none tracking-[-0.045em] text-[#0F172A] tabular-nums">{formatPlanPriceBRL(preco)}</span>
                    <span className="text-[13px] text-[#64748B]">{cycle === "annual" ? "/ano" : "/mês"}</span>
                  </div>
                  <p className="mt-2 text-[12px] leading-4 text-[#8A96A8]">
                    {cycle === "annual" ? "Total cobrado por ano, de uma vez" : "Cobrado todo mês"}
                  </p>

                  <button
                    type="button"
                    disabled={acao.disabled}
                    aria-disabled={acao.disabled}
                    // O destaque do card liga só com o cursor (ou o foco do teclado)
                    // no botão de assinar, não no card inteiro (pedido do dono,
                    // 30/11/2026). Botão desativado não dispara hover: sem destaque.
                    onMouseEnter={() => {
                      if (desktopMode && !acao.disabled) {
                        setHoveredPlan(plano.id);
                        setLastHighlightInput("hover");
                      }
                    }}
                    onMouseLeave={() => {
                      setHoveredPlan(null);
                      setLastHighlightInput((current) => current === "hover" ? (focusedPlan ? "focus" : null) : current);
                    }}
                    onFocus={(event) => {
                      if (desktopMode && !acao.disabled && event.currentTarget.matches(":focus-visible")) {
                        setFocusedPlan(plano.id);
                        setLastHighlightInput("focus");
                      }
                    }}
                    onBlur={() => {
                      setFocusedPlan(null);
                      setLastHighlightInput((current) => current === "focus" ? null : current);
                    }}
                    onClick={() => {
                      if (!acao.disabled && cycle === "monthly") upgradeModal.open({ defaultPlan: plano.id, origin: "meu-plano" });
                    }}
                    // Botão da referência "Core/Advanced" (30/11/2026): pílula chapada de
                    // 44px. Cores de borda com ! porque a regra base button[class*="border"]
                    // (index.css) é mais específica e deixava um aro cinza no azul.
                    // !shadow-none mantém o anel de foco (a exceção global zera a
                    // sombra com mais especificidade). Neutro = branco com contorno fino;
                    // destaque = azul Velo sólido com seta pequena depois do texto.
                    className={`velo-fonte-inter !shadow-none ![filter:none] mt-5 inline-flex h-11 w-full items-center justify-center rounded-full border px-5 text-[14px] font-medium leading-none tracking-[-0.01em] antialiased transition-[background-color,border-color,color,transform] duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
                      acao.disabled
                        ? "cursor-default !border-[#E6EAF0] bg-[#F5F7FA] text-[#97A2B3]"
                        : botaoCheio
                        ? "!border-[#1E3A8A] bg-[#1E3A8A] text-white active:!scale-[0.985]"
                        : "!border-[#DADFE7] bg-white text-[#111827] active:!scale-[0.985]"
                    }`}
                  >
                    <span>{acao.label}</span>
                    {/* Balão da referência (no lugar da seta, pedido do dono 30/11/2026).
                        O espaço abre em 450 ms para o texto andar sem pulo; o balão entra
                        um pouco depois (120 ms) subindo de dentro do botão (12px → 0, 600 ms):
                        a caixa com overflow-hidden esconde o começo, então ele "brota" de baixo. */}
                    {!acao.disabled && (
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-[18px] shrink-0 items-center overflow-hidden transition-[width,margin] [transition-duration:450ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${botaoCheio ? "ml-2 w-[18px]" : "ml-0 w-0"}`}
                      >
                        <IconeBalao
                          // Sem scale e com transform "none" no fim: o Chrome guardava o balão
                          // rasterizado pequeno e ampliava, e ele ficava serrilhado.
                          className={`h-[18px] w-[18px] shrink-0 transition-[opacity,transform] [transition-duration:600ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:[transition-duration:200ms] ${botaoCheio ? "opacity-100 [transform:none] [transition-delay:120ms]" : "opacity-0 [transform:translateY(12px)] [transition-delay:0ms] motion-reduce:[transform:none]"}`}
                        />
                      </span>
                    )}
                  </button>

                  <div className="mt-6 border-t border-[#EEF1F5]" />
                  <h3 className="mt-5 text-[13px] font-semibold leading-5 text-[#0F172A]">{plano.listTitle}</h3>
                  <ul className="mt-3 flex-1 space-y-3">
                    {plano.features.map(({ icon: Icon, text }) => (
                      <li key={text} className="flex items-start gap-2.5 text-[13px] leading-[19px] text-[#475569]">
                        <Icon className="mt-[2px] h-[15px] w-[15px] shrink-0 text-[#94A3B8]" strokeWidth={1.6} aria-hidden="true" />
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                  {mostrarAviso && (
                    <p className="mt-5 border-t border-[#EEF1F5] pt-3 text-[11px] leading-4 text-[#8A96A8]">
                      {disclosure.text}{" "}
                      <a href={disclosure.cancelPath} target="_blank" rel="noopener noreferrer" className="font-medium text-[#64748B] underline underline-offset-2 hover:text-[#1E3A8A] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB]">Como cancelar</a>
                    </p>
                  )}
                </article>
              </div>
              </motion.div>
            );
          })}
        </section>
      </div>
    </motion.main>,
    document.body,
  );
};

export default MeuPlanoPage;
