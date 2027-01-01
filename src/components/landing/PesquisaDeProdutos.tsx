import { type CSSProperties, type PointerEvent as PonteiroReact, type ReactNode, useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, Blocks, Car, Check, ChefHat, Sparkles, Sun, TreePine, TrendingUp, type LucideIcon } from "lucide-react";
import { BORDA_DO_MOUSE, BRILHO_DO_MOUSE, LISTRAS, LUZ_QUE_DESCE } from "@/components/landing/TresPassos";
import { useLandingStats } from "@/hooks/useLandingStats";
import { CAPITAIS, PONTOS_DO_BRASIL } from "@/components/landing/mapaDoBrasil";

/*
  Setor "Pesquisa de produtos", 30/12/2026 (pedido do dono; celular em 31/12, classes `max-sm:`): os quatro
  cartões da tradelle.io/pt, com medidas, cores e animações lidas na página deles. Entrou no
  lugar de "Feita para quem vende no Mercado Livre".

  O que muda em relação a eles, de propósito (a Velo só atua no Brasil e a landing não inventa número):
  - gráfico: buscas reais do Google Trends no Brasil. A linha verde deles é uma previsão; a nossa
    é o ano de 2026, já medido;
  - tabela: eles mostram o faturamento de marcas; a nossa, custo e preço sugerido do catálogo;
  - mural: eles mostram anúncios com gasto e alcance; o nosso, o anúncio que a IA escreve;
  - mapa: o Brasil, com o envio saindo de São Paulo (endereço público da C7Drop).
  Produtos, preços e buscas são de 30/12/2026 e não acompanham o estoque.
*/

const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";
const ML = "/brand/mercado-livre-transparente.png";
const foto = (nome: string, n = 1) => `/landing/pesquisa-${nome}-${n}.webp`;
const reais = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/* ───────── Peças comuns ───────── */

const VIDRO =
  "shadow-[inset_0_10px_14px_-8px_rgba(255,255,255,.95),inset_0_-10px_14px_-8px_rgba(255,255,255,.95),inset_12px_0_16px_-10px_rgba(176,220,255,.6),inset_-12px_0_16px_-10px_rgba(176,220,255,.75)]";
const LUZ_AO_LADO =
  "radial-gradient(30% 38% at 96% 4%, rgba(68,152,255,.24) 0%, rgba(68,152,255,0) 72%), radial-gradient(30% 38% at 6% 4%, rgba(86,224,255,.22) 0%, rgba(86,224,255,0) 72%), radial-gradient(68% 18% at 52% 0, rgba(255,255,255,.66) 0%, rgba(255,255,255,0) 76%)";
const LUZ_EMBAIXO =
  "radial-gradient(34% 36% at 4% 96%, rgba(86,224,255,.24) 0%, rgba(86,224,255,0) 72%), radial-gradient(34% 36% at 96% 96%, rgba(68,152,255,.2) 0%, rgba(68,152,255,0) 72%), radial-gradient(74% 18% at 50% 0, rgba(255,255,255,.62) 0%, rgba(255,255,255,0) 76%)";

export const seguirMouse = (e: PonteiroReact<HTMLElement>) => {
  const painel = e.currentTarget.querySelector<HTMLElement>("[data-painel]");
  if (!painel) return;
  const r = painel.getBoundingClientRect();
  painel.style.setProperty("--mx", `${e.clientX - r.left}px`);
  painel.style.setProperty("--my", `${e.clientY - r.top}px`);
};

export function Painel({ aoLado = false, atraso, className = "", children }: { aoLado?: boolean; atraso: number; className?: string; children: ReactNode }) {
  const canto = aoLado ? "rounded-b-[13px] lg:rounded-bl-none lg:rounded-r-[13px]" : "rounded-b-[13px]";
  return (
    <div data-painel className={`relative overflow-hidden border-t border-[rgba(10,44,104,.08)] bg-[rgb(247,250,255)] ${aoLado ? "lg:border-l lg:border-t-0" : ""} ${className}`}>
      <span aria-hidden="true" className="absolute inset-0">
        <span
          className="absolute left-0 top-0 size-[540px] rounded-full opacity-0 transition-opacity duration-200 group-hover/cartao:opacity-100"
          style={{ backgroundImage: BORDA_DO_MOUSE, transform: "translate(calc(var(--mx, 50%) - 270px), calc(var(--my, 0px) - 270px))" }}
        />
        <span className={`absolute inset-x-0.5 bottom-0.5 top-0 overflow-hidden bg-[rgb(247,250,255)] ${aoLado ? "lg:left-0 lg:top-0.5" : ""} ${canto}`}>
          <span className="velo-luz-do-passo absolute inset-x-0 top-0 h-[135%]" style={{ backgroundImage: LUZ_QUE_DESCE, animationDelay: `${atraso}s` }} />
          <span className="absolute -inset-[45%] opacity-0 transition-opacity duration-300 group-hover/cartao:opacity-100" style={{ backgroundImage: BRILHO_DO_MOUSE }} />
          <span className="absolute inset-0" style={{ backgroundImage: LISTRAS }} />
          <span className={`absolute inset-0 ${canto} ${VIDRO}`} />
          <span className="absolute inset-0" style={{ backgroundImage: aoLado ? LUZ_AO_LADO : LUZ_EMBAIXO }} />
        </span>
      </span>
      {children}
    </div>
  );
}

const CARTAO =
  "group/cartao overflow-hidden rounded-[16px] border border-[rgba(10,44,104,.1)] bg-white shadow-[0_1px_3px_rgba(0,31,68,.04)] transition-[border-color,box-shadow] duration-200 ease-out hover:border-[rgba(10,44,104,.16)] hover:shadow-[0_16px_36px_-20px_rgba(0,31,68,.16)]";
const JANELA =
  "relative overflow-hidden rounded-[11.5px] border border-[rgba(10,40,96,.11)] bg-white shadow-[0_0_0_1px_rgba(255,255,255,.78),0_12px_28px_-14px_rgba(4,24,62,.18)]";
const TITULO = `${POPPINS} text-[21px] font-semibold leading-[1.18] tracking-[-0.02em] text-[rgb(0,31,68)] xl:text-[24.5px]`;
const TEXTO = "mt-2 text-[14.5px] leading-[1.56] text-[rgb(51,76,105)] xl:text-[15.8px]";

/** Barrinha azul que enche em cima da aba. Quando termina, chama a próxima aba. */
const Barra = ({ segundos, aoTerminar, embaixo = false }: { segundos: number; aoTerminar: () => void; embaixo?: boolean }) => (
  <span aria-hidden="true" className={`absolute inset-x-0 block h-[3px] bg-[rgb(221,233,250)] ${embaixo ? "bottom-0" : "top-0"}`}>
    <span
      onAnimationEnd={aoTerminar}
      className="velo-barra-da-aba block h-full origin-left bg-[linear-gradient(90deg,rgb(51,144,255),rgb(0,113,245))]"
      style={{ animationDuration: `${segundos}s` }}
    />
  </span>
);

const mudaDeAba = (n: number, total: number) => (n + 1) % total;
const corDaAba = (ativa: boolean) => (ativa ? "bg-white" : "bg-[rgb(248,250,253)] hover:bg-white");
const nomeDaAba = (ativa: boolean) => (ativa ? "text-[rgb(0,31,68)]" : "text-[rgb(77,98,124)]");

/* ───────── 1. Buscas no Brasil ───────── */

/*
  Google Trends, Brasil, "Interesse ao longo do tempo" de 01/2024 a 12/2026: média das semanas de cada
  mês, com o maior mês de cada termo valendo 100. Consulta feita em 30/12/2026 (dezembro ainda parcial).
*/
const BUSCAS = [
  {
    nome: "Ventilador portátil", curto: "Ventilador", quando: "Sobe no calor", Icone: Sun, selo: "Pico no verão", resumo: "Pico em dezembro", foto: foto("ventilador"),
    meses: [36, 27, 35, 15, 13, 9, 8, 11, 31, 20, 20, 23, 35, 47, 25, 13, 8, 9, 10, 12, 16, 18, 27, 61, 38, 28, 21, 17, 12, 11, 14, 19, 23, 22, 45, 100],
  },
  {
    nome: "Caixa de som bluetooth", curto: "Caixa de som", quando: "O ano todo", Icone: Activity, selo: "Procura constante", resumo: "Procurada o ano todo", foto: foto("caixa"),
    meses: [71, 56, 57, 56, 55, 60, 61, 58, 58, 59, 80, 90, 62, 51, 59, 53, 52, 53, 60, 59, 56, 61, 75, 88, 61, 53, 52, 54, 58, 57, 62, 63, 64, 64, 92, 100],
  },
  {
    nome: "Árvore de Natal", curto: "Natal", quando: "Fim de ano", Icone: TreePine, selo: "Data especial", resumo: "Pico em novembro", foto: foto("natal"),
    meses: [4, 1, 1, 1, 1, 1, 1, 2, 6, 35, 96, 54, 9, 1, 1, 1, 1, 1, 2, 4, 10, 37, 100, 45, 16, 2, 1, 1, 1, 2, 2, 4, 12, 29, 79, 42],
  },
  {
    nome: "Carregador portátil", curto: "Carregador", quando: "Em alta", Icone: TrendingUp, selo: "Buscas em alta", resumo: "Maior procura em 3 anos", foto: foto("carregador"),
    meses: [47, 42, 38, 35, 39, 38, 42, 41, 44, 50, 49, 53, 48, 43, 47, 48, 46, 48, 56, 56, 57, 59, 63, 71, 67, 68, 65, 67, 70, 68, 82, 81, 81, 70, 100, 94],
  },
] as const;

const INICIO_DE_2026 = 24;
type Ponto = readonly [number, number];
const pontosDaBusca = (meses: readonly number[]): Ponto[] => meses.map((v, i) => [38 + (i * 518) / 35, 144 - v * 1.14] as const);
/** Curva suave que nunca passa do ponto vizinho: não desenha pico que não existe no dado. */
const curva = (p: readonly Ponto[]) =>
  p.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
    const [x0, y0] = p[i - 1];
    const inclina = (k: number) => {
      if (k <= 0 || k >= p.length - 1) return 0;
      const a = p[k][1] - p[k - 1][1];
      const b = p[k + 1][1] - p[k][1];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    };
    const passo = (x - x0) / 3;
    return `${d} C${(x0 + passo).toFixed(1)} ${(y0 + inclina(i - 1) / 3).toFixed(1)} ${(x - passo).toFixed(1)} ${(y - inclina(i) / 3).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }, "");

function CenaBuscas() {
  const [atual, setAtual] = useState(0);
  const item = BUSCAS[atual];
  const pontos = pontosDaBusca(item.meses);
  const azul = pontos.slice(0, INICIO_DE_2026 + 1);
  const verde = pontos.slice(INICIO_DE_2026);
  const pico = verde.reduce((a, b) => (b[1] < a[1] ? b : a));
  const virada = pontos[INICIO_DE_2026];
  const fecha = (p: readonly Ponto[]) => `${curva(p)} L${p[p.length - 1][0].toFixed(1)} 144 L${p[0][0].toFixed(1)} 144 Z`;

  return (
    <div className={`${JANELA} velo-cena-com-abas`}>
      <div className="flex h-[68px] items-center gap-2.5 border-b border-[rgb(237,241,247)] px-4">
        <span className="size-[41px] shrink-0 overflow-hidden rounded-[8px] border border-[rgb(228,235,244)] bg-white">
          <img src={item.foto} alt="" width={39} height={39} loading="lazy" decoding="async" className="size-full object-contain" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`${POPPINS} block truncate text-[14.4px] font-semibold leading-[1.2] tracking-[-0.015em] text-[rgb(0,31,68)]`}>{item.nome}</span>
          <span className="mt-0.5 block text-[11.4px] font-medium leading-[1.2] text-[rgb(77,98,124)] max-sm:hidden">{item.quando}</span>
          <span className="mt-1 block text-[12px] font-semibold leading-[1.2] text-[rgb(11,122,108)] sm:hidden">{item.resumo}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 max-sm:hidden rounded-[6.8px] border border-[rgba(0,113,245,.18)] bg-[rgb(237,245,255)] px-2.5 py-[5px] text-[11.4px] font-semibold leading-[1.1] text-[rgb(0,92,197)]">
          <item.Icone aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
          {item.selo}
        </span>
      </div>
      <div className="px-4 pb-2.5 pt-[13px]">
        <div className="flex items-center gap-3.5 text-[11.4px] font-medium leading-[1.1] text-[rgb(77,98,124)]">
          <span className="flex items-center gap-[5px]"><i className="block h-[2.2px] w-3.5 rounded-full bg-[rgb(0,102,230)]" />2024 e 2025</span>
          <span className="flex items-center gap-[5px]"><i className="block w-3.5 border-t-2 border-dashed border-[rgb(11,122,108)]" />2026</span>
          <span className="hidden text-[rgb(89,109,133)] sm:inline">Google Trends, Brasil</span>
          <span className="ml-auto text-[12px] font-semibold text-[rgb(11,122,108)] max-sm:hidden">{item.resumo}</span>
        </div>
        <svg key={atual} viewBox="0 0 580 172" aria-hidden="true" className="mt-[7px] block w-full max-sm:overflow-visible max-sm:[&_text]:text-[19px]">
          <defs>
            <linearGradient id="velo-busca-azul" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0066e6" stopOpacity=".15" /><stop offset="100%" stopColor="#0066e6" stopOpacity="0" /></linearGradient>
            <linearGradient id="velo-busca-verde" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0b7a6c" stopOpacity=".18" /><stop offset="100%" stopColor="#0b7a6c" stopOpacity=".04" /></linearGradient>
          </defs>
          <rect x={virada[0]} y="12" width={568 - virada[0]} height="132" fill="#f7fafc" />
          {[25, 50, 75, 100].map((n) => (
            <g key={n}>
              <line x1="38" x2="568" y1={144 - n * 1.14} y2={144 - n * 1.14} stroke="#edf1f7" />
              <text x="30" y={147.5 - n * 1.14} textAnchor="end" fill="#596d85" fontSize="10" fontWeight="500">{n}</text>
            </g>
          ))}
          <line x1="38" x2="568" y1="144" y2="144" stroke="#e2e8f0" />
          <line x1={virada[0]} x2={virada[0]} y1="12" y2="144" stroke="#94a3b8" strokeDasharray="3 4" />
          <g className="velo-linha-da-busca">
            <path d={fecha(azul)} fill="url(#velo-busca-azul)" />
            <path d={fecha(verde)} fill="url(#velo-busca-verde)" />
            <path d={curva(azul)} fill="none" stroke="#0066e6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <path d={curva(verde)} fill="none" stroke="#0b7a6c" strokeWidth="2.4" strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <circle cx={virada[0]} cy={virada[1]} r="3.8" fill="#fff" stroke="#0066e6" strokeWidth="2.2" />
          <circle cx={pico[0]} cy={pico[1]} r="8.5" fill="#0b7a6c" fillOpacity=".14" />
          <circle cx={pico[0]} cy={pico[1]} r="4.2" fill="#0b7a6c" stroke="#fff" strokeWidth="2" />
          <text x="38" y="166" fill="#596d85" fontSize="10.5" fontWeight="500">2024</text>
          <text x={pontos[12][0]} y="166" textAnchor="middle" fill="#596d85" fontSize="10.5" fontWeight="500">2025</text>
          <text x={virada[0]} y="166" textAnchor="middle" fill="#001f44" fontSize="10.5" fontWeight="700">2026</text>
          <text x="556" y="166" textAnchor="end" fill="#0b7a6c" fontSize="10.5" fontWeight="600">dezembro</text>
        </svg>
      </div>
      <div className="grid grid-cols-4 gap-px border-t border-[rgb(237,241,247)] bg-[rgb(237,241,247)]">
        {BUSCAS.map((b, i) => (
          <button key={b.nome} type="button" aria-pressed={i === atual} onClick={() => setAtual(i)} className={`relative flex h-[52px] items-center gap-2 px-[11px] text-left max-sm:h-[68px] max-sm:flex-col max-sm:justify-center max-sm:gap-1 max-sm:px-1 max-sm:pt-1 max-sm:text-center lg:max-xl:gap-1.5 lg:max-xl:px-2 transition-colors ${corDaAba(i === atual)}`}>
            {i === atual && <Barra segundos={4.5} aoTerminar={() => setAtual(mudaDeAba(i, BUSCAS.length))} />}
            <span className={`size-[31px] shrink-0 overflow-hidden lg:max-xl:size-[27px] rounded-[6.2px] border bg-white ${i === atual ? "border-[rgba(0,113,245,.34)] shadow-[0_2px_6px_rgba(0,113,245,.14)]" : "border-[rgb(227,234,243)] opacity-85"}`}>
              <img src={b.foto} alt="" width={29} height={29} loading="lazy" decoding="async" className="size-full object-contain" />
            </span>
            <span className="min-w-0 max-w-full">
              <span className={`block truncate text-[11.6px] max-sm:text-[11px] font-semibold leading-[1.18] lg:max-xl:text-[10.8px] ${nomeDaAba(i === atual)}`}>{b.curto}</span>
              <span className={`mt-px block truncate text-[10.2px] font-medium leading-[1.15] max-sm:hidden ${i === atual ? "text-[rgb(0,92,197)]" : "text-[rgb(89,109,133)]"}`}>{b.quando}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────── 2. Custo e preço do catálogo ───────── */

const NICHOS: ReadonlyArray<{ nome: string; Icone: LucideIcon; produtos: ReadonlyArray<{ nome: string; tipo: string; foto: string; custo: number; preco: number }> }> = [
  {
    nome: "Cozinha", Icone: ChefHat,
    produtos: [
      { nome: "Bomboniere", tipo: "Vidro com tampa", foto: "bomboniere", custo: 17.5, preco: 35 },
      { nome: "Mini cesto", tipo: "Para porções", foto: "cesto", custo: 20, preco: 40 },
      { nome: "Moedor de café", tipo: "Elétrico, 150 W", foto: "moedor", custo: 38, preco: 76 },
    ],
  },
  {
    nome: "Automotivo", Icone: Car,
    produtos: [
      { nome: "Receptor bluetooth", tipo: "Som do carro", foto: "receptor", custo: 19, preco: 38 },
      { nome: "Suporte magnético", tipo: "Dobrável, 360°", foto: "magnetico", custo: 18, preco: 36 },
      { nome: "Suporte para moto", tipo: "Com carregador", foto: "moto", custo: 33, preco: 66 },
    ],
  },
  {
    nome: "Brinquedos", Icone: Blocks,
    produtos: [
      { nome: "Lousa mágica", tipo: "Tela LCD", foto: "lousa", custo: 17, preco: 34 },
      { nome: "Jogo do crocodilo", tipo: "Morde o dedo", foto: "crocodilo", custo: 23, preco: 46 },
      { nome: "Cubo mágico", tipo: "3x3x3", foto: "cubo", custo: 18, preco: 36 },
    ],
  },
];
const COLUNAS = "grid grid-cols-[minmax(0,1fr)_84px_58px_96px] max-sm:grid-cols-[minmax(0,1fr)_96px] lg:max-xl:grid-cols-[minmax(0,1fr)_40px_46px_86px] items-center gap-[9px] px-[13.5px]";

function CenaCatalogo() {
  const [atual, setAtual] = useState(0);
  const maiorPreco = Math.max(...NICHOS[atual].produtos.map((p) => p.preco));
  return (
    <div className="absolute inset-x-[21px] bottom-0 top-[22px] max-sm:inset-x-3">
      <div className={`${JANELA} velo-cena-com-abas h-full rounded-b-none border-b-0`}>
        <div className="grid grid-cols-3 gap-px border-b border-[rgb(237,241,247)] bg-[rgb(237,241,247)]">
          {NICHOS.map(({ nome, Icone }, i) => (
            <button key={nome} type="button" aria-pressed={i === atual} onClick={() => setAtual(i)} className={`relative flex h-[36.5px] items-center justify-center gap-1.5 text-[11.8px] font-semibold transition-colors ${corDaAba(i === atual)} ${nomeDaAba(i === atual)}`}>
              <Icone aria-hidden="true" className={`size-3.5 ${i === atual ? "text-[rgb(0,113,245)]" : ""}`} strokeWidth={2.2} />
              {nome}
              {i === atual && <Barra embaixo segundos={5.5} aoTerminar={() => setAtual(mudaDeAba(i, NICHOS.length))} />}
            </button>
          ))}
        </div>
        <div className={`${COLUNAS} h-[38px] border-b border-[rgb(237,241,247)] text-[10.4px] font-medium leading-[1.15] text-[rgb(89,109,133)]`}>
          <span>Produto</span><span className="max-sm:hidden">Fotos</span><span className="max-sm:hidden">Custo e preço</span><span className="text-right">Preço sugerido</span>
        </div>
        {NICHOS[atual].produtos.map((p, i) => (
          <div key={p.foto} className={`velo-linha-do-catalogo ${COLUNAS} h-[72.6px] border-b border-[rgb(237,241,247)] last:border-b-0`} style={{ animationDelay: `${i * 60}ms` }}>
            <span className="flex min-w-0 items-center gap-[9.5px]">
              <span className="size-[38px] shrink-0 overflow-hidden rounded-[6.2px] border border-[rgb(227,235,245)] bg-white shadow-[0_1px_2px_rgba(0,31,68,.04)]">
                <img src={foto(p.foto)} alt="" width={36} height={36} loading="lazy" decoding="async" className="size-full object-contain" />
              </span>
              <span className="min-w-0">
                <span className={`${POPPINS} block truncate text-[13.4px] font-semibold leading-[1.2] text-[rgb(0,31,68)]`}>{p.nome}</span>
                <span className="mt-0.5 block truncate text-[10.8px] font-medium leading-[1.15] text-[rgb(89,109,133)]">{p.tipo}</span>
              </span>
            </span>
            <span className="flex gap-[5.4px] max-sm:hidden">
              {[2, 3].map((n) => (
                <span key={n} className="size-[38px] shrink-0 overflow-hidden lg:max-xl:last:hidden rounded-[6.2px] border border-[rgb(223,231,241)] bg-white shadow-[0_2px_6px_rgba(0,31,68,.05)]">
                  <img src={foto(p.foto, n)} alt="" width={36} height={36} loading="lazy" decoding="async" className="size-full object-cover" />
                </span>
              ))}
            </span>
            <svg viewBox="0 0 46 26" aria-hidden="true" className="h-[26px] w-[46px] max-sm:hidden">
              <line x1="4" x2="42" y1="25" y2="25" stroke="#e4ecf6" />
              {[{ v: p.custo, cor: "#c8e0ff" }, { v: p.preco, cor: "#0071f5" }].map(({ v, cor }, k) => {
                const altura = (v / maiorPreco) * 23;
                return <rect key={cor} x={9 + k * 17} y={25 - altura} width="12" height={altura} rx="3" fill={cor} />;
              })}
            </svg>
            <span className="text-right">
              <span className={`${POPPINS} block whitespace-nowrap text-[14.4px] font-semibold leading-[1.1] text-[rgb(0,31,68)]`}>{reais(p.preco)}</span>
              <span className="mt-[3px] inline-block whitespace-nowrap rounded-full bg-[rgb(234,248,240)] px-[6px] py-[2px] text-[10.2px] font-semibold leading-[1.15] text-[rgb(11,110,60)]">custo {reais(p.custo)}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────── 3. Anúncio escrito pela IA ───────── */

const FOTOS_DO_MURAL = Array.from({ length: 24 }, (_, i) => `/landing/passo-produto-${String(i + 1).padStart(2, "0")}.webp`);
const FILAS = [{ duracao: 96 }, { duracao: 75 }, { duracao: 86 }];
const LIMITE_DO_TITULO = 60; // limite do Mercado Livre
const ANUNCIOS = [
  { nome: "Moedor de café", foto: foto("moedor"), fotos: 11, titulo: "Moedor De Café Elétrico 150w Em Aço Inoxidável Para Grãos" },
  { nome: "Mini ventilador", foto: foto("spray"), fotos: 9, titulo: "Mini Ventilador Umidificador Portátil Usb Com Spray E Led" },
  { nome: "Suporte magnético", foto: foto("magnetico"), fotos: 8, titulo: "Suporte Magnético Dobrável 360° Para Celular No Carro" },
];

function CenaAnuncio({ produtos }: { produtos: number | null }) {
  const [atual, setAtual] = useState(0);
  const item = ANUNCIOS[atual];
  return (
    <>
      <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-center gap-2.5 overflow-hidden">
        {FILAS.map(({ duracao }, n) => {
          const fila = FOTOS_DO_MURAL.slice(n * 8, n * 8 + 8);
          return (
            <div key={duracao} className="velo-esteira-do-passo flex w-max" style={{ animationDuration: `${duracao}s`, animationDirection: "reverse", animationDelay: `${-n * 11}s` }}>
              {[...fila, ...fila, ...fila, ...fila].map((f, i) => (
                <span key={i} className="relative mr-[9.5px] block h-[84px] w-[68px] shrink-0 overflow-hidden rounded-[7.5px] border border-white/90 bg-white opacity-90 shadow-[0_4px_12px_-4px_rgba(10,40,96,.16)]">
                  <img src={f} alt="" width={66} height={82} loading="lazy" decoding="async" className="size-full object-contain" />
                  <span className="absolute bottom-1 left-1 grid size-4 place-items-center rounded-full bg-white/95 shadow-[0_1px_3px_rgba(4,20,48,.22)]"><img src={ML} alt="" width={11} height={8} loading="lazy" className="w-[11px]" /></span>
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(56%_52%,rgba(247,250,255,.56),rgba(247,250,255,0))]" />
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[42px] bg-[linear-gradient(90deg,rgba(247,250,255,.92),rgba(247,250,255,.52)_48%,rgba(247,250,255,0))]" />
      <span aria-hidden="true" className="absolute inset-y-0 right-0 w-[42px] bg-[linear-gradient(270deg,rgba(247,250,255,.92),rgba(247,250,255,.52)_48%,rgba(247,250,255,0))]" />

      <div className="velo-cena-com-abas absolute left-1/2 top-1/2 w-[338px] max-sm:w-[calc(100%-24px)] max-sm:max-w-[338px] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[11.5px] border border-[rgba(0,113,245,.24)] bg-white shadow-[0_0_0_4px_rgba(247,250,255,.78),0_18px_38px_-12px_rgba(4,24,62,.28)]">
        <div className="flex h-[37.4px] items-center gap-[7px] border-b border-[rgb(237,241,247)] bg-[rgb(250,251,253)] px-[11px]">
          <Sparkles aria-hidden="true" className="size-[13px] text-[rgb(0,113,245)]" strokeWidth={2.2} />
          <span className="whitespace-nowrap text-[11px] font-semibold text-[rgb(0,31,68)]">{produtos ? `${produtos.toLocaleString("pt-BR")} produtos` : "Catálogo da Velo"}</span>
          <span className="whitespace-nowrap text-[10.6px] font-semibold text-[rgb(0,98,214)]">Escrito com IA</span>
          <span className="-mr-2 ml-auto flex">
            {ANUNCIOS.map((a, i) => (
              <button key={a.nome} type="button" aria-label={`Ver anúncio: ${a.nome}`} aria-pressed={i === atual} onClick={() => setAtual(i)} className="grid size-6 place-items-center rounded-full">
                <i className={`block h-[5.2px] rounded-full transition-all duration-300 ${i === atual ? "w-[13px] bg-[rgb(0,102,230)]" : "w-[5.2px] bg-[rgb(203,215,230)]"}`} />
              </button>
            ))}
          </span>
        </div>
        {/* Sem barra visível, como na referência: só marca o tempo da troca. */}
        <span key={atual} aria-hidden="true" onAnimationEnd={() => setAtual(mudaDeAba(atual, ANUNCIOS.length))} className="velo-barra-da-aba absolute block size-px opacity-0" style={{ animationDuration: "4s" }} />
        <div className="flex gap-2.5 px-[11px] py-2.5">
          <span className="h-[92px] w-[74px] shrink-0 overflow-hidden rounded-[7.5px] border border-[rgba(10,40,96,.09)] bg-white">
            <img key={item.foto} src={item.foto} alt="" width={72} height={90} loading="lazy" decoding="async" className="velo-linha-do-catalogo size-full object-contain" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-baseline justify-between gap-2">
              <span className={`${POPPINS} truncate text-[13.6px] font-semibold leading-[1.4] tracking-[-0.015em] text-[rgb(0,31,68)]`}>{item.nome}</span>
              <span className="shrink-0 text-[10.8px] font-semibold text-[rgb(11,122,66)]">Para revisar</span>
            </span>
            <span key={item.titulo} className="velo-linha-do-catalogo mt-[3px] block h-[30px] text-[11px] font-medium leading-[15px] text-[rgb(51,76,105)]">{item.titulo}</span>
            <span className="mt-auto grid grid-cols-[1fr_1px_1fr] gap-3 border-t border-[rgb(237,241,247)] pt-1.5">
              <span><b className={`${POPPINS} block text-[13.4px] font-semibold leading-[1.12] text-[rgb(0,31,68)]`}>{item.titulo.length}/{LIMITE_DO_TITULO}</b><span className="block text-[10.2px] font-medium leading-[1.15] text-[rgb(89,109,133)]">letras no título</span></span>
              <i className="mt-[3px] block h-[21px] bg-[rgb(228,236,245)]" />
              <span><b className={`${POPPINS} block text-[13.4px] font-semibold leading-[1.12] text-[rgb(0,31,68)]`}>{item.fotos}</b><span className="block text-[10.2px] font-medium leading-[1.15] text-[rgb(89,109,133)]">fotos</span></span>
            </span>
          </span>
        </div>
      </div>
    </>
  );
}

/* ───────── 4. Envio para o Brasil inteiro ───────── */

type Regiao = keyof typeof PONTOS_DO_BRASIL;
const REGIOES: ReadonlyArray<{ id: Regiao; nome: string; sigla: string; estados: string; destino: Ponto; controle: Ponto; rotulo: "start" | "end" }> = [
  { id: "sudeste", nome: "Sudeste", sigla: "SE", estados: "4 estados", destino: [193.8, 168.4], controle: [200, 188], rotulo: "start" },
  { id: "nordeste", nome: "Nordeste", sigla: "NE", estados: "9 estados", destino: [251.7, 90.1], controle: [262, 158], rotulo: "start" },
  { id: "sul", nome: "Sul", sigla: "S", estados: "3 estados", destino: [147.1, 235.2], controle: [182, 224], rotulo: "end" },
  { id: "centroOeste", nome: "Centro-Oeste", sigla: "CO", estados: "3 estados e DF", destino: [115.9, 139.9], controle: [132, 184], rotulo: "end" },
  { id: "norte", nome: "Norte", sigla: "N", estados: "7 estados", destino: [90.8, 57.6], controle: [80, 164], rotulo: "end" },
];
const ORIGEM: Ponto = [176.6, 192.4];

function CenaMapa() {
  const [atual, setAtual] = useState(1);
  const r = REGIOES[atual];
  const rota = `M${ORIGEM.join(" ")} Q${r.controle.join(" ")} ${r.destino.join(" ")}`;
  return (
    <div className={`${JANELA} velo-cena-com-abas`}>
      <div className="flex h-[39px] items-center gap-[7px] border-b border-[rgb(237,241,247)] px-[15px]">
        <span className={`${POPPINS} text-[13.4px] font-semibold tracking-[-0.015em] text-[rgb(0,31,68)]`}>Brasil inteiro</span>
        <i aria-hidden="true" className="block size-[3px] max-sm:hidden rounded-full bg-[rgb(197,211,230)]" />
        <span className="text-[11.4px] font-medium text-[rgb(77,98,124)] max-sm:hidden">Etiqueta do Mercado Livre</span>
        <span className="ml-auto text-[11.8px] font-semibold text-[rgb(11,122,108)]">{r.nome} · {r.estados}</span>
      </div>
      <svg viewBox="-190 -8 640 266" aria-hidden="true" className="block h-[236px] w-full max-sm:ml-[calc(50%-312px)] max-sm:w-[568px] max-sm:max-w-none max-sm:[&_text]:text-[14px] xl:h-[262px]">
        <defs>
          <linearGradient id="velo-rota-brasil" gradientUnits="userSpaceOnUse" x1={ORIGEM[0]} y1={ORIGEM[1]} x2={r.destino[0]} y2={r.destino[1]}><stop offset="0%" stopColor="#0066e6" /><stop offset="100%" stopColor="#0b7a6c" /></linearGradient>
        </defs>
        {(Object.keys(PONTOS_DO_BRASIL) as Regiao[]).map((id) => (
          <path key={id} d={PONTOS_DO_BRASIL[id]} fill="none" strokeWidth="3.3" strokeLinecap="round" className="transition-[stroke] duration-500" stroke={id === r.id ? "#7fc0b6" : "#c9d8ea"} />
        ))}
        {CAPITAIS.map(([x, y]) => {
          if (x === ORIGEM[0] && y === ORIGEM[1]) return null;
          const mx = (x + ORIGEM[0]) / 2 + (ORIGEM[1] - y) * 0.16;
          const my = (y + ORIGEM[1]) / 2 + (x - ORIGEM[0]) * 0.16;
          return (
            <g key={`${x}-${y}`}>
              <path d={`M${ORIGEM.join(" ")} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x} ${y}`} fill="none" stroke="#8fb2da" strokeOpacity=".4" strokeWidth=".9" strokeDasharray="2.6 3.6" strokeLinecap="round" />
              <circle cx={x} cy={y} r="2.3" fill="#719bce" stroke="#fff" strokeWidth=".9" />
            </g>
          );
        })}
        <g key={r.id}>
          <path d={rota} pathLength={100} fill="none" stroke="url(#velo-rota-brasil)" strokeOpacity=".14" strokeWidth="7" strokeLinecap="round" strokeDasharray="100 102" className="velo-rota-do-mapa" />
          <path d={rota} pathLength={100} fill="none" stroke="url(#velo-rota-brasil)" strokeWidth="2.7" strokeLinecap="round" strokeDasharray="100 102" className="velo-rota-do-mapa" />
          <g className="velo-chegada-do-mapa">
            <circle cx={r.destino[0]} cy={r.destino[1]} r="9.5" fill="#0b7a6c" fillOpacity=".16" />
            <circle cx={r.destino[0]} cy={r.destino[1]} r="4.4" fill="#0b7a6c" stroke="#fff" strokeWidth="2" />
            <text x={r.destino[0] + (r.rotulo === "start" ? 14 : -14)} y={r.destino[1] + 4} textAnchor={r.rotulo} fill="#0b7a6c" stroke="#fff" strokeWidth="7" strokeLinejoin="round" paintOrder="stroke" fontSize="11.5" fontWeight="600">{r.nome}</text>
          </g>
        </g>
        <circle cx={ORIGEM[0]} cy={ORIGEM[1]} r="10.5" fill="#0066e6" fillOpacity=".14" />
        <circle cx={ORIGEM[0]} cy={ORIGEM[1]} r="4.6" fill="#0066e6" stroke="#fff" strokeWidth="2.1" />
        <text x={ORIGEM[0] + 14} y={ORIGEM[1] + 14} fill="#001f44" stroke="#fff" strokeWidth="3.5" paintOrder="stroke" fontSize="11.5" fontWeight="700">Fornecedor<tspan className="max-sm:hidden">, em São Paulo</tspan></text>
      </svg>
      <div className="grid grid-cols-5 gap-px border-t border-[rgb(237,241,247)] bg-[rgb(237,241,247)]">
        {REGIOES.map((g, i) => (
          <button key={g.id} type="button" aria-pressed={i === atual} onClick={() => setAtual(i)} className={`relative flex h-[43px] items-center gap-1.5 px-2 text-left max-sm:justify-center transition-colors ${corDaAba(i === atual)}`}>
            {i === atual && <Barra segundos={3.8} aoTerminar={() => setAtual(mudaDeAba(i, REGIOES.length))} />}
            <span aria-hidden="true" className="hidden size-[21px] shrink-0 place-items-center rounded-full bg-[rgb(237,245,255)] text-[8.5px] max-sm:grid max-sm:size-7 max-sm:text-[11px] md:grid lg:max-xl:hidden font-bold text-[rgb(0,92,197)] shadow-[0_0_0_1px_rgba(0,102,230,.18)]">{g.sigla}</span>
            <span className="min-w-0 max-sm:sr-only">
              <span className={`block truncate text-[11px] font-semibold leading-[1.18] ${nomeDaAba(i === atual)}`}>{g.nome}</span>
              <span className={`mt-px block truncate text-[9.8px] font-medium leading-[1.15] ${i === atual ? "text-[rgb(0,92,197)]" : "text-[rgb(89,109,133)]"}`}>{g.estados}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────── Seção ───────── */

const GARANTIAS = ["Sem estoque antecipado", "Rastreio no painel", "Fornecedor brasileiro"];

type Props = {
  revela: (atraso?: number) => { "data-revela": string; style: CSSProperties };
  rotuloDoBotao: string;
  aoComecar: () => void;
};

export function PesquisaDeProdutos({ revela, rotuloDoBotao, aoComecar }: Props) {
  // Total real do catálogo; sem ele, o cartão da IA mostra só "Catálogo da Velo".
  const { produtos } = useLandingStats();
  // As abas só correm com a seção na tela: fora dela, nada fica trocando à toa.
  const secao = useRef<HTMLElement>(null);
  const [naTela, setNaTela] = useState(false);
  useEffect(() => {
    if (!secao.current || typeof IntersectionObserver === "undefined") return;
    const olho = new IntersectionObserver(([e]) => setNaTela(e.isIntersecting));
    olho.observe(secao.current);
    return () => olho.disconnect();
  }, []);

  const lado = "lg:grid lg:grid-cols-[466fr_724fr]";
  const textoAoLado = "px-6 py-6 max-sm:px-5 lg:flex lg:flex-col lg:justify-center lg:px-7 lg:py-8 xl:px-[34px]";
  return (
    <section ref={secao} data-na-tela={naTela} id="pesquisa-de-produtos" aria-labelledby="titulo-pesquisa" className="velo-pesquisa scroll-mt-[72px] overflow-hidden bg-white pb-12 pt-10 lg:py-[68px]">
      <div className="mx-auto max-w-[1240px] px-6 max-sm:px-4">
        <div {...revela()} className="mx-auto max-w-[740px] text-center">
          <h2 id="titulo-pesquisa" className={`${POPPINS} text-balance text-[38px] font-semibold leading-[1.1] tracking-[-0.028em] text-[rgb(0,31,68)] max-sm:text-[30px] xl:text-[46px]`}>
            Pesquisa de produtos com dados reais do Brasil.
          </h2>
          <p className="mx-auto mt-3.5 max-w-[640px] text-balance text-[16px] leading-[1.5] text-[rgb(51,76,105)] xl:text-[18.5px]">
            Veja custo e preço sugerido antes de anunciar e deixe o fornecedor embalar e enviar cada pedido.
          </p>
        </div>

        <div className="mt-8 grid gap-4 lg:mt-10 lg:grid-cols-2 lg:gap-[22px]">
          <div {...revela()} className="lg:col-span-2"><article onPointerMove={seguirMouse} className={`${CARTAO} ${lado}`}>
            <div className={textoAoLado}>
              <h3 className={TITULO}>Escolha produtos que <br className="hidden lg:block" />as pessoas já procuram</h3>
              <p className={TEXTO}>Tem produto para o calor, para o fim de ano e para o ano todo. No catálogo você vê o custo, o estoque e o preço sugerido de cada um.</p>
            </div>
            <Painel aoLado atraso={-2.8} className="p-4 max-sm:p-3 lg:px-[26px] lg:py-6"><CenaBuscas /></Painel>
          </article></div>

          <div {...revela()}><article onPointerMove={seguirMouse} className={`${CARTAO} flex h-full flex-col`}>
            <div className="flex-1 px-6 py-6 max-sm:px-5 lg:px-7">
              <h3 className={TITULO}>Compare custo e preço <br className="hidden lg:block" />antes de anunciar</h3>
              <p className={TEXTO}>Cada produto já mostra quanto o fornecedor cobra e um preço sugerido. Você define o valor final do seu anúncio.</p>
            </div>
            <Painel atraso={-1.5} className="h-[316px] shrink-0"><CenaCatalogo /></Painel>
          </article></div>

          <div {...revela(90)}><article onPointerMove={seguirMouse} className={`${CARTAO} flex h-full flex-col`}>
            <div className="flex-1 px-6 py-6 max-sm:px-5 lg:px-7">
              <h3 className={TITULO}>Deixe a IA escrever <br className="hidden lg:block" />o anúncio com você</h3>
              <p className={TEXTO}>A Velo monta o título e a descrição a partir do produto escolhido. Você revisa, muda o que quiser e publica no Mercado{"\u00a0"}Livre.</p>
            </div>
            <Painel atraso={-1.5} className="h-[316px] shrink-0"><CenaAnuncio produtos={produtos} /></Painel>
          </article></div>

          <div {...revela()} className="lg:col-span-2"><article onPointerMove={seguirMouse} className={`${CARTAO} ${lado}`}>
            <div className={textoAoLado}>
              <h3 className={TITULO}>O fornecedor embala e <br className="hidden lg:block" />envia cada pedido</h3>
              <p className={TEXTO}>Quando sai uma venda, você paga o custo do produto pelo painel. O fornecedor despacha direto para o seu cliente, em qualquer estado do Brasil.</p>
              <ul className="mt-[17px] flex flex-wrap gap-x-[13px] gap-y-1.5 border-t border-[rgb(232,237,244)] pt-3.5">
                {GARANTIAS.map((g) => (
                  <li key={g} className="flex items-center gap-1 text-[12.4px] font-medium leading-[1.25] text-[rgb(0,31,68)]">
                    <Check aria-hidden="true" className="size-3.5 text-[rgb(11,122,66)]" strokeWidth={2.2} />{g}
                  </li>
                ))}
              </ul>
            </div>
            <Painel aoLado atraso={-0.3} className="p-4 max-sm:p-3 lg:px-[26px] lg:py-6"><CenaMapa /></Painel>
          </article></div>
        </div>

        <div {...revela(80)} className="mt-7 flex justify-center lg:mt-9">
          <button type="button" onClick={aoComecar} className="velo-botao-azul inline-flex h-[52px] min-w-[249px] items-center justify-center gap-2 rounded-[8px] px-7 text-[17px] font-semibold text-white max-sm:w-full">
            {rotuloDoBotao}
            <ArrowRight aria-hidden="true" className="size-[17px]" strokeWidth={2.2} />
          </button>
        </div>
      </div>
    </section>
  );
}
