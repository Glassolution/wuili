/* Dados e ícones dos três planos pagos, no desenho dos cards da Velo
   (30/11/2026). Usados pelos cards das Configurações (`CardsDosPlanos`) e pela
   vitrine do modal de planos (`VitrineDosPlanos`). */
import {
  Brain,
  Headphones,
  Image,
  Layers,
  MessageSquare,
  Package,
  RefreshCw,
  Sparkles,
  Store,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { PLAN_LIMITS } from "@/lib/planLimits";
import type { VeloPaidPlanId } from "@/lib/planPricing";

export type IconeDoPlano = (props: { className?: string }) => JSX.Element;

export type CardDoPlano = {
  id: VeloPaidPlanId;
  nome: string;
  Icone: IconeDoPlano;
  /** Degradê da moldura do destaque e cor do texto da faixa. */
  moldura: string;
  corDaFaixa: string;
  faixa: string;
  descricao: string;
  /** "Tudo do X, mais" vale porque os limites (_shared/plan-limits.ts) só crescem. */
  tituloDaLista: string;
  recursos: { Icone: LucideIcon; texto: string }[];
};

const IconeRaio: IconeDoPlano = ({ className }) => (
  <svg viewBox="0 0 256 256" className={className} aria-hidden="true">
    <path
      fill="#2563EB"
      d="M215.8 118.2 103.8 238.2a8 8 0 0 1-13.6-7.3l14.7-73.3-57.7-21.7a8 8 0 0 1-3-13l112-120a8 8 0 0 1 13.6 7.3l-14.7 73.4 57.6 21.6a8 8 0 0 1 3 13Z"
    />
  </svg>
);

const IconeChama: IconeDoPlano = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="velo-cards-planos-chama" x1="5" y1="3" x2="19" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#F43F9E" />
        <stop offset="1" stopColor="#A33BE8" />
      </linearGradient>
    </defs>
    <path
      fill="url(#velo-cards-planos-chama)"
      fillRule="evenodd"
      d="M11.2 1.6c.2-.4.7-.5 1-.2 1.9 1.7 3.4 3.6 4.4 5.5.3-.6.5-1.3.6-2 .1-.5.6-.7 1-.4 1.9 1.6 3.3 4.4 3.3 7.4 0 5.4-4.3 9.6-9.5 9.6S2.5 17.3 2.5 12c0-2.9 1.3-5.3 3.1-7.2.4-.4 1-.2 1.1.3.2.9.6 1.7 1.2 2.4.5-2.3 1.8-4.2 3.3-5.9Z M12 21c2.2 0 3.9-1.7 3.9-3.8 0-1.8-1-3.2-2.4-4.6-.3-.3-.7-.2-.9.2-.2.5-.5.9-.9 1.2-.2-1-.7-2-1.4-2.7-.3-.3-.8-.2-.9.2-.6 1.4-1.8 2.6-1.8 4.7 0 2.1 1.8 4.8 4.4 4.8Z"
    />
  </svg>
);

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

/** Balão de conversa branco com três pontos (o ícone do botão da referência). */
export const IconeBalao = ({ className }: { className?: string }) => (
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

const base = PLAN_LIMITS.base;
const pro = PLAN_LIMITS.pro;
const business = PLAN_LIMITS.business;

export const PLANOS_DA_VELO: CardDoPlano[] = [
  {
    id: "base",
    nome: "Base",
    Icone: IconeRaio,
    moldura: "bg-[linear-gradient(180deg,#D3DCFC_0%,#DFE6FD_40%,#E9EEFE_100%)]",
    corDaFaixa: "text-[#2F45C5]",
    faixa: "Ideal para quem está começando",
    descricao: "Para começar a publicar e vender no Mercado Livre.",
    tituloDaLista: "O que está incluso:",
    recursos: [
      { Icone: Zap, texto: `Até ${base.products} anúncios ativos e ${base.productsPerMonth} publicações por mês` },
      { Icone: Store, texto: `${base.marketplaces} marketplace conectado` },
      { Icone: Sparkles, texto: `${base.salesPages} página de vendas gerada por IA` },
      { Icone: Image, texto: `${base.aiImagesPerMonth} imagens com IA por mês` },
      { Icone: MessageSquare, texto: `${base.aiCharacters} avatares · ${base.atlasMessagesPerDay} mensagens por dia com o Tilo` },
    ],
  },
  {
    id: "pro",
    nome: "Pro",
    Icone: IconeChama,
    moldura: "bg-[linear-gradient(180deg,#FBD0E8_0%,#FCDDEF_40%,#FDEAF5_100%)]",
    corDaFaixa: "text-[#BE185D]",
    faixa: "Mais escolhido",
    descricao: "Mais volume e automação para publicar com agilidade.",
    tituloDaLista: "Tudo do Base, mais:",
    recursos: [
      { Icone: Package, texto: `Até ${pro.products} anúncios ativos e ${pro.productsPerMonth} publicações por mês` },
      { Icone: RefreshCw, texto: "Publicação em lote, variações e sincronização automática" },
      { Icone: Store, texto: `Até ${pro.marketplaces} marketplaces conectados` },
      { Icone: Layers, texto: `${pro.salesPages} páginas de venda e ${pro.stores} lojas com IA` },
      { Icone: Image, texto: `${pro.aiCharacters} avatares, ${pro.aiImagesPerMonth} imagens, ${pro.aiVideosPerMonth} vídeos e ${pro.atlasMessagesPerDay} mensagens/dia` },
      { Icone: Headphones, texto: "Suporte prioritário" },
    ],
  },
  {
    id: "business",
    nome: "Business",
    Icone: IconeDiamante,
    moldura: "bg-[linear-gradient(180deg,#D4D6DC_0%,#E1E3E8_40%,#ECEDF0_100%)]",
    corDaFaixa: "text-[#111827]",
    faixa: "Ideal para operações em escala",
    descricao: "Capacidade ilimitada para operações em escala.",
    tituloDaLista: "Tudo do Pro, mais:",
    recursos: [
      { Icone: Zap, texto: "Anúncios e publicações ilimitados" },
      { Icone: Store, texto: "Marketplaces, páginas de venda e lojas ilimitados" },
      { Icone: Image, texto: `${business.aiImagesPerMonth} imagens, ${business.aiVideosPerMonth} vídeos e ${business.aiCharacters} avatares de IA` },
      { Icone: MessageSquare, texto: `${business.atlasMessagesPerDay} mensagens por dia com o Tilo` },
      { Icone: Brain, texto: "IA estratégica avançada e analytics premium" },
      { Icone: Headphones, texto: "Suporte dedicado" },
    ],
  },
];

export const CURVA_DOS_PLANOS = "[transition-timing-function:cubic-bezier(0.22,1,0.36,1)]";
