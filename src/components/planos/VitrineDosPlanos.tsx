/* Vitrine do modal de planos (01/12/2026, pedido do dono, referência de modal
   de planos com mascotes): fundo creme, logo + X no topo, título em serifa,
   rótulo do ciclo, painel cinza com Base e Pro em cartões brancos (pontinhos
   nos cantos, preço em serifa, lista, descrição, botão preto e mascote no canto),
   faixa do Business embaixo e rodapé com pagamento e renovação (ordem pedida pelo
   dono em 01/12/2026). Só a estrutura vem da
   referência; textos, preços e limites são os da Velo.

   Fica a animação dos cards da antiga página "Seu plano": no computador, com o
   cursor (ou o foco do teclado) no botão, o card ganha a moldura colorida com a
   faixa em cima, o ícone cresce, o botão fica azul e o balão entra. No celular,
   sem hover, o plano pedido (ou o Pro) fica destacado. Mascotes: os agentes da
   Velo (`src/assets/agentes/grandes`). */
import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Lock, X } from "lucide-react";
import { VeloLogo } from "@/components/VeloLogo";
import { usePlan } from "@/hooks/usePlan";
import { getPlanCardAction } from "@/lib/planCardAction";
import { PLAN_LIMITS } from "@/lib/planLimits";
import type { VeloPaidPlanId } from "@/lib/planPricing";
import mascoteSino from "@/assets/agentes/grandes/sino.webp";
import mascoteConcha from "@/assets/agentes/grandes/concha.webp";
import mascoteLua from "@/assets/agentes/grandes/lua.webp";
import { CURVA_DOS_PLANOS, IconeBalao, PLANOS_DA_VELO, type CardDoPlano } from "./dadosDosPlanos";

export type CicloDaVitrine = "monthly" | "annual" | "lifetime";

export type PrecoNaVitrine = {
  /** Valor já formatado (ex.: "R$ 89,90"). */
  valor: string;
  /** "/mês", "/ano" ou "uma vez". */
  unidade: string;
  /** Linha pequena embaixo do preço (ex.: "Cobrança mensal"). */
  linha: string;
  /** Preço cheio riscado, quando houver desconto. */
  riscado?: string;
};

const MASCOTES: Record<VeloPaidPlanId, string> = {
  base: mascoteLua,
  pro: mascoteConcha,
  business: mascoteSino,
};

const ROTULO_DO_CICLO: Record<CicloDaVitrine, string> = {
  monthly: "Planos mensais",
  annual: "Planos anuais",
  lifetime: "Planos vitalícios",
};

const curva = CURVA_DOS_PLANOS;
const planoPorId = (id: VeloPaidPlanId) => PLANOS_DA_VELO.find((plano) => plano.id === id) as CardDoPlano;

/* Etiqueta amarela "Seu plano", como na referência. */
const SeuPlano = () => (
  <span className="shrink-0 rounded-full border border-[#E8D486] bg-[#FFF6D3] px-2.5 py-[3px] text-[12px] font-medium leading-4 text-[#6B5714]">
    Seu plano
  </span>
);

/* Pontinhos nos quatro cantos do cartão branco. */
const PontosDosCantos = () => (
  <>
    {["left-[7px] top-[7px]", "right-[7px] top-[7px]", "bottom-[7px] left-[7px]", "bottom-[7px] right-[7px]"].map((lugar) => (
      <span key={lugar} aria-hidden="true" className={`pointer-events-none absolute ${lugar} h-[3px] w-[3px] rounded-full bg-[#D5D4CF]`} />
    ))}
  </>
);

const Mascote = ({ id, ativo, className }: { id: VeloPaidPlanId; ativo: boolean; className: string }) => (
  <span aria-hidden="true" className={`pointer-events-none absolute select-none ${className}`}>
    <span className="absolute inset-x-[14%] bottom-[2px] h-[10px] rounded-[50%] bg-black/[0.09] blur-[2px]" />
    <img
      src={MASCOTES[id]}
      alt=""
      draggable={false}
      loading="lazy"
      className={`relative h-full w-full object-contain transition-transform duration-500 ${curva} motion-reduce:transition-none ${ativo ? "-translate-y-1.5 -rotate-[5deg]" : ""}`}
    />
  </span>
);

type BotaoProps = {
  id: VeloPaidPlanId;
  rotulo: string;
  desativado: boolean;
  cheio: boolean;
  carregando: boolean;
  sandbox: boolean;
  onClick: () => void;
  aoEntrar: () => void;
  aoSair: () => void;
  aoFocar: (visivel: boolean) => void;
  aoDesfocar: () => void;
};

/* Botão pílula preto da referência. No destaque fica azul e o balão entra. */
const BotaoDoPlano = ({ rotulo, desativado, cheio, carregando, sandbox, onClick, aoEntrar, aoSair, aoFocar, aoDesfocar }: BotaoProps) => (
  <button
    type="button"
    disabled={desativado || carregando}
    aria-disabled={desativado}
    onMouseEnter={aoEntrar}
    onMouseLeave={aoSair}
    onFocus={(evento) => aoFocar(evento.currentTarget.matches(":focus-visible"))}
    onBlur={aoDesfocar}
    onClick={onClick}
    className={`!shadow-none ![filter:none] inline-flex h-11 shrink-0 items-center justify-center rounded-full px-5 text-[14.5px] font-medium leading-none tracking-[-0.01em] transition-[background-color,color,transform] duration-300 ${curva} motion-reduce:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:ring-offset-white ${
      desativado
        ? "cursor-default bg-[#E9E8E4] text-[#9A9993]"
        : cheio
          ? "bg-[#1E3A8A] text-white active:scale-[0.985]"
          : "bg-[#161616] text-white hover:bg-[#2A2A2A] active:scale-[0.985]"
    }`}
  >
    {carregando ? (
      <span className="flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {sandbox ? "Ativando…" : "Redirecionando…"}
      </span>
    ) : (
      <>
        <span>{rotulo}</span>
        {!desativado && (
          <span
            aria-hidden="true"
            className={`inline-flex h-[18px] shrink-0 items-center overflow-hidden transition-[width,margin] [transition-duration:450ms] ${curva} motion-reduce:transition-none ${cheio ? "ml-2 w-[18px]" : "ml-0 w-0"}`}
          >
            <IconeBalao
              className={`h-[18px] w-[18px] shrink-0 transition-[opacity,transform] [transition-duration:600ms] ${curva} motion-reduce:transition-opacity motion-reduce:[transition-duration:200ms] ${cheio ? "opacity-100 [transform:none] [transition-delay:120ms]" : "opacity-0 [transform:translateY(12px)] [transition-delay:0ms] motion-reduce:[transform:none]"}`}
            />
          </span>
        )}
      </>
    )}
  </button>
);

type Props = {
  ciclo: CicloDaVitrine;
  opcoesDeCiclo: { id: CicloDaVitrine; label: string }[];
  aoTrocarCiclo: (ciclo: CicloDaVitrine) => void;
  precoDe: (id: VeloPaidPlanId) => PrecoNaVitrine;
  aoEscolher: (id: VeloPaidPlanId) => void;
  escolhendo: VeloPaidPlanId | null;
  sandbox: boolean;
  /** Plano pedido por quem abriu o modal: fica destacado no celular. */
  planoPedido?: VeloPaidPlanId;
  aoFechar: () => void;
  /** Texto à esquerda do rodapé (pagamento). */
  rodapeEsquerda: ReactNode;
  /** Texto à direita do rodapé (renovação). */
  rodapeDireita?: ReactNode;
  tituloId: string;
};

export const VitrineDosPlanos = ({
  ciclo,
  opcoesDeCiclo,
  aoTrocarCiclo,
  precoDe,
  aoEscolher,
  escolhendo,
  sandbox,
  planoPedido,
  aoFechar,
  rodapeEsquerda,
  rodapeDireita,
  tituloId,
}: Props) => {
  const { plan: planoAtual, loading } = usePlan();
  const planoComparado = (planoAtual === "go" ? "base" : planoAtual) as "gratis" | VeloPaidPlanId;
  const [desktop, setDesktop] = useState(false);
  const [sobCursor, setSobCursor] = useState<VeloPaidPlanId | null>(null);
  const [comFoco, setComFoco] = useState<VeloPaidPlanId | null>(null);
  const [ultimaEntrada, setUltimaEntrada] = useState<"cursor" | "foco" | null>(null);
  const destaqueNoCelular: VeloPaidPlanId = planoPedido && planoPedido !== "business" ? planoPedido : "pro";
  const destaque: VeloPaidPlanId | null = !desktop
    ? destaqueNoCelular
    : ultimaEntrada === "cursor"
      ? (sobCursor ?? comFoco)
      : ultimaEntrada === "foco"
        ? (comFoco ?? sobCursor)
        : null;

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const sincronizar = () => {
      setDesktop(media.matches);
      if (!media.matches) {
        setSobCursor(null);
        setComFoco(null);
        setUltimaEntrada(null);
      }
    };
    sincronizar();
    media.addEventListener("change", sincronizar);
    return () => media.removeEventListener("change", sincronizar);
  }, []);

  const propsDoBotao = (id: VeloPaidPlanId) => {
    const acao = getPlanCardAction(planoComparado, id, { loading, sandbox });
    return {
      acao,
      botao: {
        id,
        rotulo: acao.label,
        desativado: acao.disabled || (escolhendo !== null && escolhendo !== id),
        carregando: escolhendo === id,
        cheio: destaque === id && !acao.disabled,
        sandbox,
        onClick: () => {
          if (!acao.disabled) aoEscolher(id);
        },
        aoEntrar: () => {
          if (desktop && !acao.disabled) {
            setSobCursor(id);
            setUltimaEntrada("cursor");
          }
        },
        aoSair: () => {
          setSobCursor(null);
          setUltimaEntrada((anterior) => (anterior === "cursor" ? (comFoco ? "foco" : null) : anterior));
        },
        aoFocar: (visivel: boolean) => {
          if (desktop && !acao.disabled && visivel) {
            setComFoco(id);
            setUltimaEntrada("foco");
          }
        },
        aoDesfocar: () => {
          setComFoco(null);
          setUltimaEntrada((anterior) => (anterior === "foco" ? null : anterior));
        },
      },
    };
  };

  const business = PLAN_LIMITS.business;
  const precoBusiness = precoDe("business");
  const { botao: botaoBusiness } = propsDoBotao("business");

  return (
    <div className="velo-fonte-inter text-[#1A1A1A]" data-velo-flat-buttons="">
      <header className="flex items-center justify-between gap-4">
        <VeloLogo size="sm" variant="dark" />
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar planos"
          title="Fechar (Esc)"
          className="grid h-9 w-9 place-items-center rounded-full text-[#5E5D58] transition hover:bg-black/[0.05] hover:text-[#1A1A1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
        >
          <X className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
        </button>
      </header>

      <div className="-mt-1 text-center">
        <h2 id={tituloId} className="velo-titulo text-[30px] leading-[1.1] text-[#1A1A1A] sm:text-[34px]">
          Qual plano combina com a sua loja?
        </h2>
        <p className="mt-1.5 text-[15px] leading-6 text-[#5E5D58] [@media(min-width:768px)_and_(max-height:860px)]:hidden">Do primeiro anúncio à operação em escala.</p>
        {opcoesDeCiclo.length > 1 ? (
          <div className="mt-2.5 inline-flex rounded-full bg-black/[0.06] p-[3px]" role="group" aria-label="Período de cobrança">
            {opcoesDeCiclo.map((opcao) => {
              const ativo = ciclo === opcao.id;
              return (
                <button
                  key={opcao.id}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => aoTrocarCiclo(opcao.id)}
                  className={`h-8 min-w-[96px] rounded-full px-4 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${ativo ? "bg-white text-[#1A1A1A] shadow-[0_1px_2px_rgba(15,23,42,0.10)]" : "text-[#6B6A64] hover:text-[#1A1A1A]"}`}
                >
                  {opcao.label}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-2 text-[12px] font-medium uppercase tracking-[0.14em] text-[#6B6A64]">{ROTULO_DO_CICLO[ciclo]}</p>
        )}
      </div>

      {/* Painel cinza com os dois planos de cima. A faixa vazia no topo é onde
          aparece o texto do destaque. */}
      <section
        aria-label={ROTULO_DO_CICLO[ciclo]}
        className="mt-4 grid gap-3 rounded-[14px] bg-[#E8E7E3] p-2 sm:p-3 md:grid-cols-2 [@media(min-width:768px)_and_(max-height:860px)]:mt-3 [@media(min-width:768px)_and_(max-height:860px)]:p-2"
      >
        {(["base", "pro"] as const).map((id) => {
          const plano = planoPorId(id);
          const ativo = destaque === id;
          const atual = !loading && planoComparado === id;
          const preco = precoDe(id);
          const { botao } = propsDoBotao(id);
          return (
            <div key={id} data-plan-card={id} data-destaque={ativo ? "sim" : undefined} className="relative isolate flex flex-col rounded-[12px] px-[5px] pb-[5px]">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 -z-10 rounded-[12px] ${plano.moldura} origin-center transition-[opacity,transform] duration-500 ${curva} motion-reduce:transition-opacity motion-reduce:duration-200 ${ativo ? "scale-100 opacity-100" : "scale-[0.97] opacity-0 motion-reduce:scale-100"}`}
              />
              <div className="flex h-8 shrink-0 items-center justify-center [@media(min-width:768px)_and_(max-height:860px)]:h-7">
                <span className={`text-[12px] font-medium ${plano.corDaFaixa} transition-[opacity,transform] duration-500 ${curva} motion-reduce:transition-opacity ${ativo ? "translate-y-0 opacity-100 delay-75" : "translate-y-1 opacity-0 delay-0 motion-reduce:translate-y-0"}`}>
                  {plano.faixa}
                </span>
              </div>

              <article className="relative flex flex-1 flex-col rounded-[6px] bg-white px-5 pb-4 pt-4 sm:px-6">
                <PontosDosCantos />
                <div className="flex min-h-[28px] items-center justify-between gap-2">
                  <h3 className="flex min-w-0 items-center gap-2.5 text-[21px] font-normal leading-7 tracking-[-0.015em] text-[#1A1A1A]">
                    <plano.Icone className={`h-5 w-5 shrink-0 transition-transform duration-500 ${curva} motion-reduce:transition-none ${ativo ? "scale-[1.12]" : "scale-100"}`} />
                    {plano.nome}
                  </h3>
                  {atual && <SeuPlano />}
                </div>

                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
                  {preco.riscado && <s className="mr-1 text-[14px] text-[#9A9993]">{preco.riscado}</s>}
                  <span className="velo-titulo text-[36px] leading-none text-[#1A1A1A] tabular-nums">{preco.valor}</span>
                  <span className="text-[15px] text-[#6B6A64]">{preco.unidade}</span>
                </div>
                <p className="mt-1 text-[12px] text-[#8A8983]">{preco.linha}</p>

                <div className="mt-3 border-t border-[#ECEBE7]" />
                <p className="mt-3 text-[12.5px] font-medium text-[#8A8983]">{plano.tituloDaLista}</p>
                <ul className="mt-2 space-y-1.5 [@media(min-width:768px)_and_(max-height:860px)]:space-y-0.5">
                  {plano.recursos.map(({ Icone, texto }) => (
                    <li key={texto} className="flex items-start gap-2.5 text-[14px] leading-[20px] text-[#3A3A37]">
                      <Icone className="mt-[3px] h-[15px] w-[15px] shrink-0 text-[#8E8D87]" strokeWidth={1.6} aria-hidden="true" />
                      <span>{texto}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 border-t border-[#ECEBE7]" />
                <p className="mt-3 pr-[92px] text-[14px] leading-5 text-[#5E5D58] sm:pr-[110px]">{plano.descricao}</p>
                <div className="mt-3.5 flex flex-1 items-end pr-[92px] sm:pr-[110px]">
                  <BotaoDoPlano {...botao} />
                </div>
                <Mascote id={id} ativo={ativo} className="bottom-3 right-3 h-[84px] w-[84px] sm:bottom-3.5 sm:right-4 sm:h-[96px] sm:w-[96px]" />
              </article>
            </div>
          );
        })}
      </section>

      {/* Faixa do Business, o plano de escala. */}
      <section
        aria-label="Plano Business"
        className="relative mt-3 flex flex-col gap-4 overflow-hidden rounded-[14px] bg-[#E8E7E3] px-5 py-3.5 [@media(min-width:768px)_and_(max-height:860px)]:py-2.5 sm:flex-row sm:items-center sm:gap-6 sm:pr-[150px]"
      >
        <div className="min-w-0 flex-1 pr-[90px] sm:pr-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-[20px] font-normal leading-7 tracking-[-0.015em] text-[#1A1A1A]">Opere em escala com o Business</h3>
            {!loading && planoComparado === "business" && <SeuPlano />}
          </div>
          <p className="mt-1 text-[14.5px] leading-5 text-[#3A3A37]">{planoPorId("business").descricao}</p>
          <p className="mt-1.5 text-[13px] leading-5 text-[#6B6A64]">
            {precoBusiness.valor}
            {precoBusiness.unidade === "uma vez" ? " uma vez" : precoBusiness.unidade} · Anúncios ilimitados no Mercado Livre · {business.aiImagesPerMonth} imagens com IA por mês · {business.atlasMessagesPerDay} mensagens por dia com o Tilo · Suporte dedicado
          </p>
        </div>
        <div className="shrink-0">
          <BotaoDoPlano {...botaoBusiness} />
        </div>
        <span aria-hidden="true" className="pointer-events-none absolute -bottom-6 right-0 h-12 w-[170px] rounded-[50%] bg-[#DEDDD8]" />
        <Mascote id="business" ativo={destaque === "business"} className="right-3 top-3 h-[78px] w-[78px] sm:bottom-1 sm:right-6 sm:top-auto sm:h-[96px] sm:w-[96px]" />
      </section>

      <footer className="mt-3 flex flex-col gap-2 text-[13px] leading-5 text-[#6B6A64] sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <p className="flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          {rodapeEsquerda}
        </p>
        {rodapeDireita && <div className="sm:max-w-[520px] sm:text-right">{rodapeDireita}</div>}
      </footer>
    </div>
  );
};
