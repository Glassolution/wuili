import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  Brain,
  Crown,
  Headphones,
  Image,
  Info,
  Layers,
  MessageSquare,
  Package,
  RefreshCw,
  Sparkles,
  Store,
  Zap,
  X,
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

type PlanCard = {
  id: VeloPaidPlanId;
  name: string;
  icon: LucideIcon;
  description: string;
  /** Título da lista. "Tudo do X, mais" só porque os limites do servidor
   *  (_shared/plan-limits.ts) só crescem de Base → Pro → Business. */
  listTitle: string;
  features: PlanFeature[];
};

const base = PLAN_LIMITS.base;
const pro = PLAN_LIMITS.pro;
const business = PLAN_LIMITS.business;

const PLANS: PlanCard[] = [
  {
    id: "base",
    name: "Base",
    icon: Package,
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
    icon: Zap,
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
    icon: Crown,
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
      <button
        type="button"
        onClick={() => navigate("/dashboard", { replace: true })}
        aria-label="Fechar planos e voltar ao início"
        title="Fechar"
        className="fixed right-5 top-5 z-10 grid h-10 w-10 place-items-center rounded-full border border-[#DCE3F0] bg-white text-[#475569] shadow-sm transition hover:border-[#B7C8E5] hover:text-[#1E3A8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] sm:right-8 sm:top-7"
      >
        <X className="h-5 w-5" strokeWidth={1.7} />
      </button>

      <div className="velo-fonte-inter mx-auto w-full max-w-[1160px] px-5 pb-14 pt-16 sm:px-8 sm:pt-[74px]">
        <motion.header className="mx-auto max-w-[720px] text-center" {...subir(0.04)}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[#2563EB]">Planos Velo</p>
          <h1 className="mt-2.5 text-[30px] font-semibold leading-tight tracking-[-0.035em] text-[#142B52] sm:text-[38px]">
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
            const isPro = plano.id === "pro";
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
                  className={`pointer-events-none absolute inset-0 -z-10 rounded-[26px] bg-[linear-gradient(180deg,#D3DCFC_0%,#DFE6FD_40%,#E9EEFE_100%)] origin-center transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:duration-200 ${destaque ? "scale-100 opacity-100" : "scale-[0.965] opacity-0 motion-reduce:scale-100"}`}
                />
                <div className="flex h-9 shrink-0 items-center justify-center">
                  {isPro && (
                    <span className={`text-[12px] font-medium tracking-[-0.005em] text-[#2F45C5] transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity ${destaque ? "translate-y-0 opacity-100 delay-75" : "translate-y-1 opacity-0 delay-0 motion-reduce:translate-y-0"}`}>
                      Mais escolhido
                    </span>
                  )}
                </div>
                <article
                  className={`flex flex-1 flex-col rounded-[20px] border bg-white px-6 pb-6 pt-6 transition-[border-color,box-shadow] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${destaque ? "border-transparent shadow-none" : "border-[#E3E7EE] shadow-[0_0_0_rgba(15,23,42,0)] hover:border-[#D2D9E4] hover:shadow-[0_14px_32px_-20px_rgba(15,23,42,0.22)]"}`}
                >
                  <div className="flex min-h-[28px] items-center justify-between gap-3">
                    <h2 className="flex min-w-0 items-center gap-2.5 text-[20px] font-semibold leading-7 tracking-[-0.02em] text-[#0F172A]">
                      <plano.icon className={`h-[19px] w-[19px] shrink-0 text-[#2563EB] transition-transform duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${destaque ? "scale-[1.1]" : "scale-100"}`} strokeWidth={2} aria-hidden="true" />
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
                    {/* A seta entra deslizando (largura, opacidade e posição) para o texto
                        andar suave para o lado, sem pulo. */}
                    {!acao.disabled && (
                      <span
                        aria-hidden="true"
                        className={`inline-flex shrink-0 items-center overflow-hidden transition-[width,margin,opacity,transform] duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity ${botaoCheio ? "ml-1.5 w-[15px] translate-x-0 opacity-100" : "ml-0 w-0 -translate-x-1 opacity-0"}`}
                      >
                        <ArrowUpRight className="h-[15px] w-[15px] shrink-0 text-white/85" strokeWidth={2.2} />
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
