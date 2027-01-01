import { type CSSProperties, type PointerEvent as PonteiroReact, type ReactNode, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Headphones, Package, Plus, Search, Sparkles, Truck } from "lucide-react";
import { BandeiraRedonda } from "@/components/landing/CabecalhoVitrine";

/*
  Logo abaixo do topo, 30/12/2026 (celular em 31/12, classes `max-sm:`) (pedido do dono): a faixa fina e os
  "três passos" da tradelle.io/pt, com medidas, cores e animações lidas na página deles.

  O que muda em relação a eles, de propósito:
  - a faixa deles mostra jornais ("Na mídia"). A Velo não saiu neles, então a nossa traz o
    que a plataforma tem;
  - o cartão 1 deles mostra lucro ("+$26.95"). A landing não promete ganho: o nosso mostra
    custo e preço sugerido de um produto do catálogo;
  - produtos, fotos e preços vieram do catálogo público em 30/12/2026
    (`public/landing/passo-*.webp`, só ilustração: não acompanham o estoque).
*/

const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";
const DESTAQUE = { foto: "/landing/passo-destaque.webp", custo: "R$ 35", preco: "R$ 70,00" };
const FOTOS = Array.from({ length: 24 }, (_, i) => `/landing/passo-produto-${String(i + 1).padStart(2, "0")}.webp`);
const ML = "/brand/mercado-livre-transparente.png";

/* ───────── Faixa fina ───────── */

const ITENS_DA_FAIXA = [
  { rotulo: "Mercado Livre", icone: <img src={ML} alt="" width={34} height={24} className="h-[22px] w-auto" /> },
  { rotulo: "Anúncio com IA", icone: <Sparkles className="size-[18px]" strokeWidth={2.2} /> },
  { rotulo: "Sem estoque", icone: <Package className="size-[18px]" strokeWidth={2.2} /> },
  { rotulo: "O fornecedor envia", icone: <Truck className="size-[19px]" strokeWidth={2.2} /> },
  { rotulo: "Suporte humano", icone: <Headphones className="size-[18px]" strokeWidth={2.2} /> },
];

const ItemDaFaixa = ({ rotulo, icone }: (typeof ITENS_DA_FAIXA)[number]) => (
  <li className={`${POPPINS} flex items-center gap-1.5 whitespace-nowrap text-[14px] font-semibold leading-[22px] tracking-[-0.02em] text-[rgb(40,40,40)] opacity-60 grayscale max-sm:text-[16px] xl:text-[17px]`}>
    <span aria-hidden="true">{icone}</span>
    {rotulo}
  </li>
);

export function FaixaDaVelo() {
  return (
    <div className="border-b border-[rgb(237,241,247)] bg-white px-6 pb-[22px] pt-[18px] max-sm:px-0 max-sm:pb-7 lg:pb-9 lg:pt-4">
      {/* Celular: uma linha só, passando (a segunda cópia fecha a volta). */}
      <div className="sm:hidden">
        <p className="text-center text-[12px] font-medium leading-[17px] text-[rgba(0,31,68,.7)]">Com a Velo</p>
        <div className="mt-3 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_32px,#000_calc(100%-32px),transparent)]">
          <div className="velo-esteira-do-passo flex w-max" style={{ animationDuration: "26s" }}>
            {[0, 1].map((copia) => (
              <ul key={copia} aria-hidden={copia === 1 || undefined} className="flex shrink-0 items-center gap-7 pr-7">
                {ITENS_DA_FAIXA.map((item) => <ItemDaFaixa key={item.rotulo} {...item} />)}
              </ul>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto flex max-sm:hidden max-w-[1192px] items-center justify-center gap-5 lg:gap-8">
        <p className="hidden shrink-0 text-[13px] font-medium leading-[18px] text-[rgba(0,31,68,.7)] lg:block">Com a Velo</p>
        <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 xl:gap-x-9">
          {ITENS_DA_FAIXA.map((item) => <ItemDaFaixa key={item.rotulo} {...item} />)}
        </ul>
      </div>
    </div>
  );
}

/* ───────── Cenas dos cartões ───────── */

export const LISTRAS =
  "repeating-linear-gradient(90deg, rgba(255,255,255,.72) 0 1px, rgba(255,255,255,.14) 2px, rgba(255,255,255,0) 12px, rgba(255,255,255,0) 24px, rgba(255,255,255,.12) 34px, rgba(0,75,185,.047) 35px, rgba(0,75,185,.047) 36px)";
export const LUZ_QUE_DESCE =
  "linear-gradient(rgba(0,124,252,0) 0%, rgba(0,130,255,.047) 32%, rgba(0,115,248,.125) 62%, rgba(28,152,255,.063) 78%, rgba(0,113,245,0) 94%)";
const LUZ_DO_CANTO =
  "radial-gradient(34% 38% at 4% 4%, rgba(86,224,255,.26) 0%, rgba(86,224,255,0) 72%), radial-gradient(34% 38% at 96% 4%, rgba(68,152,255,.22) 0%, rgba(68,152,255,0) 72%), radial-gradient(72% 24% at 50% 0, rgba(255,255,255,.64) 0%, rgba(255,255,255,0) 76%)";
export const BRILHO_DO_MOUSE =
  "radial-gradient(68% 64% at 28% 28%, rgba(86,212,255,.24) 0%, rgba(86,212,255,0) 70%), radial-gradient(62% 58% at 74% 72%, rgba(0,118,255,.16) 0%, rgba(0,118,255,0) 70%)";
export const BORDA_DO_MOUSE =
  "radial-gradient(circle closest-side, rgba(0,118,255,.98) 0%, rgba(38,178,255,.85) 28%, rgba(96,206,255,.42) 56%, rgba(96,206,255,0) 100%)";

/** Fundo dos três cartões: listras, luz que desce e borda que acende onde o mouse está. */
function FundoDaCena() {
  return (
    <span aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-t-[15px]">
      <span
        className="absolute left-0 top-0 size-[540px] rounded-full opacity-0 transition-opacity duration-200 group-hover/passo:opacity-100"
        style={{ backgroundImage: BORDA_DO_MOUSE, transform: "translate(calc(var(--mx, 190px) - 270px), calc(var(--my, 0px) - 270px))" }}
      />
      <span className="absolute inset-0.5 bottom-0 overflow-hidden rounded-t-[13px] bg-[rgb(247,250,255)]">
        <span className="velo-luz-do-passo absolute inset-x-0 top-0 h-[135%]" style={{ backgroundImage: LUZ_QUE_DESCE }} />
        <span
          className="absolute -inset-[45%] opacity-0 transition-opacity duration-300 group-hover/passo:opacity-100"
          style={{ backgroundImage: BRILHO_DO_MOUSE, transform: "translate(calc((var(--mx, 190px) - 190px) * .42), calc((var(--my, 112px) - 112px) * .37))" }}
        />
        <span className="absolute inset-0" style={{ backgroundImage: LISTRAS }} />
        <span className="absolute inset-0 rounded-t-[13px] shadow-[inset_0_6px_14px_-4px_rgba(176,220,255,.5),inset_0_1px_0_rgba(255,255,255,.96),inset_12px_0_14px_-12px_rgba(176,220,255,.6),inset_-12px_0_14px_-12px_rgba(176,220,255,.6)]" />
        <span className="absolute inset-0" style={{ backgroundImage: LUZ_DO_CANTO }} />
      </span>
    </span>
  );
}

/** Desenho feito em 381×223 (cartão a 1440px) e encolhido quando o cartão é mais estreito. */
const Palco = ({ children }: { children: ReactNode }) => (
  <div className="absolute left-1/2 top-1/2 h-[223px] w-[381px] -translate-x-1/2 -translate-y-1/2 scale-[.9] lg:scale-[.83] xl:scale-100">{children}</div>
);
const FotoDestaque = ({ className }: { className: string }) => (
  <img src={DESTAQUE.foto} alt="" loading="lazy" decoding="async" className={`block bg-white object-contain ${className}`} />
);
const CARTAO_FLUTUANTE =
  "absolute border border-[rgba(10,44,104,.11)] bg-white shadow-[0_0_0_2px_rgba(255,255,255,.72),0_16px_32px_-14px_rgba(4,24,62,.22)]";

function CenaEscolha() {
  return (
    <>
      <div className="absolute inset-0 flex flex-col justify-center gap-[9.5px] [mask-image:linear-gradient(90deg,transparent,rgba(0,0,0,.92)_11%,rgba(0,0,0,.92)_89%,transparent)]">
        {[
          { duracao: 30, volta: true },
          { duracao: 36, volta: false },
          { duracao: 33, volta: true },
        ].map((fila, n) => {
          const fotos = FOTOS.slice(n * 8, n * 8 + 8);
          return (
            <div key={fila.duracao} className="velo-esteira-do-passo flex w-max" style={{ animationDuration: `${fila.duracao}s`, animationDirection: fila.volta ? "reverse" : "normal" }}>
              {[...fotos, ...fotos].map((foto, i) => (
                <span key={i} className="mr-[9.5px] block size-[52px] shrink-0 overflow-hidden rounded-[10px] border border-[rgba(10,44,104,.08)] bg-white opacity-[.92] shadow-[0_4px_10px_-6px_rgba(4,24,62,.16)]">
                  <img src={foto} alt="" width={50} height={50} loading="lazy" decoding="async" className="size-full object-contain" />
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <Palco>
        <div className="absolute left-[83.5px] top-[67px] flex h-[89px] w-[214px] items-center gap-3.5 rounded-[14.5px] border border-[rgba(0,113,245,.42)] bg-white/[.97] px-[13px] shadow-[0_0_0_3px_rgba(255,255,255,.72),0_18px_36px_-14px_rgba(0,42,112,.26),0_6px_14px_-6px_rgba(0,113,245,.18)]">
          <span className="relative block size-16 shrink-0">
            <FotoDestaque className="size-full rounded-[10px] border border-[rgb(221,231,245)] p-0.5" />
            <span className="absolute -left-[5.5px] -top-[5.5px] grid size-[23.5px] place-items-center rounded-full border-2 border-white bg-[rgb(0,113,245)] text-white shadow-[0_4px_10px_-2px_rgba(0,113,245,.48)]">
              <Search className="size-[11px]" strokeWidth={3} />
            </span>
          </span>
          <span className="relative block w-[108px]">
            <span className="absolute left-0 top-0 text-[10px] font-medium leading-none text-[rgb(89,109,133)]">custo {DESTAQUE.custo}</span>
            <svg viewBox="0 0 104 34" fill="none" preserveAspectRatio="none" className="block h-[34px] w-full">
              <path d="M3 28 C18 27, 28 24, 42 21 C56 18, 69 12, 98 6 L98 33 L3 33 Z" fill="rgba(0,113,245,.11)" />
              <path d="M3 28 C18 27, 28 24, 42 21 C56 18, 69 12, 98 6" stroke="#0071f5" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="98" cy="6" r="3.8" fill="#fff" stroke="#0071f5" strokeWidth="2.2" />
            </svg>
            <span className="mt-1.5 flex items-center justify-between">
              <span className={`${POPPINS} text-[17.5px] font-bold leading-none tracking-[-0.03em] text-[rgb(11,122,66)]`}>{DESTAQUE.preco}</span>
              <span className="grid size-[21.5px] shrink-0 place-items-center rounded-full bg-[rgb(232,250,239)] text-[rgb(11,122,66)]">
                <svg viewBox="0 0 12 12" fill="none" className="size-[11.5px]"><path d="M2.5 9.5L9.5 2.5M9.5 2.5H4.5M9.5 2.5V7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
            </span>
          </span>
        </div>
      </Palco>
    </>
  );
}

function CenaPublica() {
  const atras = "absolute left-[13px] top-[9px] size-[66px] overflow-hidden rounded-[11px] border border-[rgba(10,44,104,.1)] bg-white p-1 opacity-90 shadow-[0_10px_22px_-12px_rgba(4,24,62,.24)]";
  return (
    <Palco>
      <div className="absolute left-[30.5px] top-[69.5px] h-[84px] w-[88px]">
        <span className={atras} style={{ transform: "translate(-13px,4.5px) rotate(-11deg) scale(.88)" }}><img src={FOTOS[4]} alt="" loading="lazy" className="size-full object-contain" /></span>
        <span className={atras} style={{ transform: "translate(12.5px,5px) rotate(10deg) scale(.88)" }}><img src={FOTOS[2]} alt="" loading="lazy" className="size-full object-contain" /></span>
        <FotoDestaque className="absolute left-2 top-1.5 size-[72px] rounded-[11px] border border-[rgba(0,113,245,.3)] p-1 shadow-[0_0_0_2px_rgba(255,255,255,.85),0_14px_28px_-12px_rgba(0,42,112,.28)]" />
      </div>
      <div className="absolute left-[128.5px] top-24 flex h-[31px] items-center gap-[2.5px] text-[rgb(0,113,245)]">
        <span className="h-0.5 w-3 rounded-full bg-[linear-gradient(90deg,rgba(0,113,245,.18),rgba(0,113,245,.65))]" />
        <span className="grid size-[31px] place-items-center rounded-full border-2 border-white bg-[rgb(0,113,245)] text-white shadow-[0_0_0_1px_rgba(0,113,245,.22),0_8px_18px_-6px_rgba(0,113,245,.52)]">
          <Plus className="size-[17px]" strokeWidth={2.6} />
        </span>
        <ChevronRight className="-ml-0.5 size-[18px]" strokeWidth={2.6} />
      </div>
      <div className={`${CARTAO_FLUTUANTE} left-[198px] top-8 h-[159.5px] w-[152px] rounded-[12.5px]`}>
        <div className="relative flex h-[30.5px] items-center rounded-t-[11.5px] border-b border-[rgb(237,241,247)] bg-[rgb(250,251,253)] px-[9.5px]">
          <span className="flex gap-[3px]">{[0, 1, 2].map((n) => <i key={n} className="block size-[4.2px] rounded-full bg-[rgb(214,224,238)]" />)}</span>
          <img src={ML} alt="" className="absolute left-1/2 h-[17px] w-auto -translate-x-1/2" />
        </div>
        <div className="mx-[8.5px] mt-[7.5px] h-[24.5px] rounded-[6.5px] bg-[linear-gradient(135deg,rgb(237,245,255),rgb(219,234,254))] px-2 pt-[6.5px]">
          <i className="block h-[4.5px] w-[72px] rounded-full bg-[rgba(0,113,245,.28)]" />
          <i className="mt-[3px] block h-[3.8px] w-[42px] rounded-full bg-[rgba(0,113,245,.16)]" />
        </div>
        <div className="mx-[8.5px] mt-[7.5px] flex gap-[7px]">
          <div className="h-[78.5px] w-[63px] rounded-[7.5px] border border-[rgba(0,113,245,.36)] bg-[rgb(242,248,255)] p-1 text-center">
            <FotoDestaque className="size-[53px] rounded-[5px]" />
            <span className="mt-1 block text-[10.6px] font-bold leading-[11.6px] text-[rgb(0,31,68)]">{DESTAQUE.preco}</span>
          </div>
          <div className="h-[78.5px] w-[63px] rounded-[7.5px] border border-[rgb(237,241,247)] bg-[rgb(250,252,255)] p-1">
            <img src={FOTOS[2]} alt="" loading="lazy" className="size-[53px] rounded-[5px] bg-white object-contain" />
            <i className="mx-auto mt-[6.5px] block h-[5.5px] w-[34px] rounded-full bg-[rgb(220,230,244)]" />
          </div>
        </div>
        <span className="absolute -right-2 -top-2 grid size-[25px] place-items-center rounded-full border-2 border-white bg-[rgb(16,163,82)] text-white shadow-[0_6px_14px_-4px_rgba(16,163,82,.48)]">
          <Check className="size-3" strokeWidth={3} />
        </span>
      </div>
    </Palco>
  );
}

function CenaVende() {
  return (
    <Palco>
      <div className={`${CARTAO_FLUTUANTE} left-[38.5px] top-[37px] flex h-[58px] w-[304px] items-center gap-2.5 rounded-[12px] px-2.5`}>
        <span className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-[rgb(245,232,170)] bg-[rgb(255,251,228)]">
          <img src={ML} alt="" className="h-[18px] w-auto" />
        </span>
        <span className="flex flex-1 items-center gap-2">
          <span className="text-[13.4px] font-semibold leading-none text-[rgb(0,31,68)]">Nova venda</span>
          <span className="inline-flex h-[24.5px] items-center rounded-full border border-[rgb(188,234,208)] bg-[rgb(232,250,239)] px-2.5 text-[12.2px] font-bold leading-none text-[rgb(11,122,66)]">{DESTAQUE.preco}</span>
        </span>
        <FotoDestaque className="size-[38px] rounded-[7.5px] border border-[rgb(227,235,246)]" />
      </div>
      <div className="absolute left-[184px] top-[97px] flex h-[22px] w-3 flex-col items-center text-[rgb(0,113,245)]">
        <span className="h-[11px] w-0.5 rounded-full bg-[linear-gradient(rgba(0,113,245,.25),rgba(0,113,245,.78))]" />
        <svg viewBox="0 0 12 10" fill="none" className="-mt-[3px] h-[9.5px] w-[11px]"><path d="M2.2 2.2L6 6.8L9.8 2.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      <div className={`${CARTAO_FLUTUANTE} left-[38.5px] top-[117px] flex h-[69px] w-[304px] items-center gap-[9px] rounded-[12px] px-[11.5px]`}>
        <span className="grid size-[38px] shrink-0 place-items-center rounded-[9.5px] border border-[rgb(201,224,255)] bg-[rgb(237,245,255)]">
          <img src="/landing/logo-96.webp" alt="" className="size-[22px] object-contain" />
        </span>
        <span className="relative flex h-[30px] flex-1 items-center">
          <span className="h-0.5 w-[calc(100%-4px)] rounded-full bg-[linear-gradient(90deg,rgba(0,113,245,.45),rgba(16,163,82,.65))]" />
          <svg viewBox="0 0 10 12" fill="none" className="absolute right-0 top-1/2 h-[11px] w-[9.5px] -translate-y-1/2 text-[rgb(16,163,82)]"><path d="M2.5 2.2L7 6L2.5 9.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="absolute left-1/2 grid size-[29px] -translate-x-1/2 place-items-center rounded-full border border-[rgb(203,224,251)] bg-white shadow-[0_4px_12px_-4px_rgba(0,113,245,.34)]">
            <svg viewBox="0 0 18 18" fill="none" className="size-[16.5px]"><path d="M9 2.2L15.2 5.6V12.4L9 15.8L2.8 12.4V5.6L9 2.2Z" fill="#eaf3ff" stroke="#0066e6" strokeWidth="1.45" strokeLinejoin="round" /><path d="M2.8 5.6L9 9L15.2 5.6M9 9V15.8" stroke="#0066e6" strokeWidth="1.45" strokeLinejoin="round" /></svg>
          </span>
        </span>
        <span className="flex h-[47px] w-[101px] shrink-0 flex-col items-center justify-center gap-[5px] rounded-[9px] border border-[rgb(227,237,249)] bg-[rgb(247,250,255)]">
          <span className="flex items-center gap-1.5">
            <BandeiraRedonda />
            <span className="grid size-[18px] place-items-center rounded-full bg-[rgb(16,163,82)] text-white"><Check className="size-[11px]" strokeWidth={3} /></span>
          </span>
          <span className="text-[11.4px] font-semibold leading-none text-[rgb(0,31,68)]">Pedido enviado</span>
        </span>
      </div>
    </Palco>
  );
}

/* ───────── Cartão com foto ───────── */

/**
 * Cartão largo logo abaixo dos passos. Na referência o texto diz que a plataforma envia, em
 * modo automático; na Velo quem envia é o fornecedor, depois que o lojista confirma o pedido.
 * A foto é a de campanha da tela de login, recortada (script de imagens da landing).
 */
function CartaoDeVenda() {
  const Linha = ({ icone, origem, corDaOrigem, momento, titulo, texto, fim }: { icone: ReactNode; origem: string; corDaOrigem: string; momento: string; titulo: string; texto: string; fim: ReactNode }) => (
    <div className="flex h-[72px] items-center gap-3 px-[13.5px] lg:h-[62px] lg:gap-2.5 lg:px-[11.5px] xl:h-[72px] xl:gap-3 xl:px-[13.5px]">
      {icone}
      <span className="min-w-0 flex-1 text-left">
        <span className="flex gap-1 text-[11.2px] leading-[13.4px] lg:text-[10px] xl:text-[11.2px]">
          <span className={`font-semibold ${corDaOrigem}`}>{origem}</span>
          <span className="text-[rgb(148,163,184)]">·</span>
          <span className="font-medium text-[rgb(89,109,133)]">{momento}</span>
        </span>
        <span className="mt-[1.6px] block truncate text-[14.2px] font-semibold leading-[17.3px] text-[rgb(0,31,68)] lg:text-[12.6px] xl:text-[14.2px]">{titulo}</span>
        <span className="mt-[1.6px] block truncate text-[12.2px] leading-[15.6px] text-[rgb(77,98,124)] lg:text-[11px] xl:text-[12.2px]">{texto}</span>
      </span>
      <span className="hidden shrink-0 md:block">{fim}</span>
    </div>
  );
  const quadrado = "grid size-[38px] shrink-0 place-items-center rounded-[8px] lg:size-[33px] xl:size-[38px]";
  return (
    <div className="relative mt-5 h-[260px] overflow-hidden rounded-[16px] border border-[rgb(226,232,240)] bg-[rgb(222,225,230)] max-sm:h-auto max-sm:bg-[rgb(246,249,254)] md:aspect-[3/1] md:h-auto lg:mt-6">
      <img
        src="/landing/venda-celular-800.webp"
        srcSet="/landing/venda-celular-800.webp 800w, /landing/venda-celular-1512.webp 1512w"
        sizes="(min-width: 1240px) 1192px, calc(100vw - 48px)"
        alt="Pessoa sorrindo ao olhar o celular em casa"
        width={1512}
        height={504}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 size-full object-cover object-[15%_50%] max-sm:relative max-sm:h-[210px] max-sm:object-[12%_50%]"
      />
      <div className="absolute right-3.5 top-1/2 w-[264px] -translate-y-1/2 max-sm:static max-sm:w-auto max-sm:translate-y-0 max-sm:p-4 md:left-[51.5%] md:right-auto md:w-[44.5%] lg:left-[54%] lg:w-[391px] xl:left-[55.1%] xl:w-[460px]">
        <p className={`${POPPINS} text-balance text-[21px] font-semibold leading-[1.12] tracking-[-0.03em] text-[rgb(0,31,68)] md:whitespace-nowrap lg:text-[24.5px] xl:text-[29px]`}>Você vende. O fornecedor envia.</p>
        <div className="mt-3.5 overflow-hidden rounded-[12px] border border-[rgb(220,228,238)] bg-white shadow-[0_14px_32px_-18px_rgba(0,31,68,.18)] lg:mt-3 xl:mt-3.5">
          <Linha
            icone={<span className={`${quadrado} border border-[rgb(245,232,170)] bg-[rgb(255,251,228)]`}><img src={ML} alt="" className="h-[18px] w-auto" /></span>}
            origem="Mercado Livre"
            corDaOrigem="text-[rgb(51,76,105)]"
            momento="agora"
            titulo={`Nova venda · ${DESTAQUE.preco}`}
            texto="Caixa de som com microfone"
            fim={<FotoDestaque className="size-[46px] rounded-[6.5px] border border-[rgb(228,235,243)] lg:size-10 xl:size-[46px]" />}
          />
          <div className="border-t border-[rgb(237,241,247)] bg-[rgb(250,251,253)]">
            <Linha
              icone={<span className={`${quadrado} border border-[rgb(201,224,255)] bg-[rgb(237,245,255)]`}><img src="/landing/logo-96.webp" alt="" className="size-[22px] object-contain" /></span>}
              origem="Velo"
              corDaOrigem="text-[rgb(0,98,214)]"
              momento="no seu painel"
              titulo="Pedido confirmado"
              texto="O fornecedor embala e envia"
              fim={
                <span className="flex items-center gap-1 rounded-[5.5px] bg-[rgb(234,247,240)] px-2 py-[4.5px] text-[11.4px] font-semibold leading-none text-[rgb(11,110,60)]">
                  <Check aria-hidden="true" className="size-[11px]" strokeWidth={2.6} />
                  Enviado
                </span>
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────── Seção ───────── */

const PASSOS = [
  {
    titulo: "Escolha o produto",
    texto: "Veja no catálogo o custo no fornecedor, o preço sugerido e os produtos em alta, com ajuda do Tilo, a IA da Velo.",
    descricao: `Produtos do catálogo e um exemplo com custo de ${DESTAQUE.custo} e preço sugerido de ${DESTAQUE.preco}`,
    Cena: CenaEscolha,
  },
  {
    titulo: "Publique com IA",
    texto: "Conecte sua conta do Mercado Livre. A IA monta título, descrição e fotos; você revisa e publica.",
    descricao: "Produto do catálogo virando anúncio no Mercado Livre",
    Cena: CenaPublica,
  },
  {
    titulo: "Venda sem estoque",
    texto: "Saiu uma venda, o pedido aparece no seu painel. Você confirma, e o fornecedor brasileiro embala e envia.",
    descricao: "Venda no Mercado Livre passando pela Velo até o envio do pedido",
    Cena: CenaVende,
  },
];

const seguirMouse = (evento: PonteiroReact<HTMLElement>) => {
  const caixa = evento.currentTarget.getBoundingClientRect();
  evento.currentTarget.style.setProperty("--mx", `${evento.clientX - caixa.left}px`);
  evento.currentTarget.style.setProperty("--my", `${evento.clientY - caixa.top}px`);
};

type Props = {
  /** Atributos da entrada ao rolar, da página (`revela`). */
  revela: (ms?: number) => { "data-revela": string; style: CSSProperties };
  rotuloDoBotao: string;
  aoComecar: () => void;
};

export function TresPassos({ revela, rotuloDoBotao, aoComecar }: Props) {
  // No celular e no tablet os cartões deslizam de lado, com setas e pontos embaixo.
  const lista = useRef<HTMLOListElement>(null);
  const [atual, setAtual] = useState(0);
  // Cartão + 12 de espaço (352 no tablet; no celular acompanha a tela).
  const larguraDoPasso = () => ((lista.current?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 340) + 12;
  const aoDeslizar = () => {
    const el = lista.current;
    if (!el) return;
    // No fim da linha o último cartão não chega a encostar na esquerda: o fim vale como o último.
    const noFim = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    setAtual(noFim ? PASSOS.length - 1 : Math.round(el.scrollLeft / larguraDoPasso()));
  };
  // Vai para o começo exato de um cartão: parar no meio faz o encaixe voltar para trás.
  const irAte = (n: number) => lista.current?.scrollTo({ left: n * larguraDoPasso(), behavior: "smooth" });
  const seta = "grid size-8 place-items-center rounded-full border border-[rgb(214,224,238)] bg-white text-[rgb(0,31,68)] shadow-[0_1px_2px_rgba(0,31,68,.08)] transition-opacity disabled:opacity-35";

  return (
    <section id="como-funciona" aria-labelledby="titulo-passos" className="scroll-mt-[72px] overflow-hidden bg-white pb-12 pt-12 lg:pb-16 lg:pt-[68px]">
      <div className="mx-auto max-w-[1240px] px-6 max-sm:px-4">
        <div {...revela()} className="mx-auto max-w-[700px] text-center">
          <h2 id="titulo-passos" className={`${POPPINS} text-balance text-[38px] font-semibold leading-[1.12] tracking-[-0.025em] text-[rgb(0,31,68)] max-sm:text-[30px] xl:text-[44px]`}>
            Do zero ao primeiro anúncio em três passos
          </h2>
          <p className="mx-auto mt-3.5 max-w-[600px] text-balance text-[16px] leading-[1.55] text-[rgb(51,76,105)] xl:text-[18px]">
            Escolha um produto do catálogo, publique no Mercado{"\u00a0"}Livre com a ajuda da IA e deixe o envio com o fornecedor.
          </p>
        </div>

        <ol
          ref={lista}
          onScroll={aoDeslizar}
          className="-mx-6 -mb-6 mt-[30px] flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-6 max-sm:-mx-4 max-sm:px-4 max-sm:[scroll-padding-inline:16px] [scroll-padding-inline:24px] [scrollbar-width:none] lg:mx-0 lg:mt-11 lg:grid lg:grid-cols-3 lg:gap-[22px] lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
        >
          {PASSOS.map(({ titulo, texto, descricao, Cena }, i) => (
            <li key={titulo} {...revela(i * 90)} className="w-[340px] shrink-0 snap-start max-sm:w-[min(340px,calc(100vw-56px))] lg:w-auto lg:min-w-0">
              <article
                onPointerMove={seguirMouse}
                className="group/passo flex h-full flex-col rounded-[16px] border border-[rgba(10,44,104,.1)] bg-white shadow-[0_1px_2px_rgba(0,31,68,.04)] transition-[border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-[rgba(10,44,104,.16)] hover:shadow-[0_14px_32px_-18px_rgba(0,31,68,.16)]"
              >
                <div role="img" aria-label={descricao} className="relative h-[210px] shrink-0 overflow-hidden rounded-t-[15px] border-b border-[rgb(226,234,246)] bg-[rgb(247,250,255)] lg:h-[190px] xl:h-[224px]">
                  <FundoDaCena />
                  <Cena />
                </div>
                <div className="px-5 pb-6 pt-5 xl:px-6 xl:pt-[22px]">
                  <h3 className={`${POPPINS} flex items-center gap-[9.5px] text-[18px] font-semibold leading-6 tracking-[-0.018em] text-[rgb(0,31,68)] xl:text-[20px]`}>
                    <span aria-hidden="true" className="grid size-[26px] shrink-0 place-items-center rounded-[7px] border border-[rgb(214,229,252)] bg-[rgb(238,244,254)] text-[13.2px] font-bold leading-none tracking-normal text-[rgb(0,98,214)] [font-family:'Inter',ui-sans-serif,system-ui,sans-serif]">{i + 1}</span>
                    {titulo}
                  </h3>
                  <p className="mt-2 text-[14.5px] leading-[1.56] text-[rgb(51,76,105)] xl:text-[15.2px]">{texto}</p>
                </div>
              </article>
            </li>
          ))}
        </ol>

        <div className="mt-5 flex items-center justify-center gap-4 lg:hidden">
          <button type="button" aria-label="Passo anterior" disabled={atual === 0} onClick={() => irAte(atual - 1)} className={seta}><ChevronLeft aria-hidden="true" className="size-4" strokeWidth={2.2} /></button>
          <span aria-hidden="true" className="flex items-center gap-3">
            {PASSOS.map((passo, i) => <i key={passo.titulo} className={`block h-1.5 rounded-full transition-all duration-300 ${i === atual ? "w-[22px] bg-[rgb(0,113,245)]" : "w-1.5 bg-[rgb(190,210,236)]"}`} />)}
          </span>
          <button type="button" aria-label="Próximo passo" disabled={atual === PASSOS.length - 1} onClick={() => irAte(atual + 1)} className={seta}><ChevronRight aria-hidden="true" className="size-4" strokeWidth={2.2} /></button>
        </div>

        <div {...revela()}><CartaoDeVenda /></div>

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
