/* Cards dos planos no modelo da página "Seu plano" (`MeuPlanoPage.tsx`,
   referência "Core/Advanced", 30/11/2026): ícone cheio + nome, moldura
   colorida com faixa no destaque, preço grande, botão pílula com o balão e
   lista "Tudo do X, mais:". Usados na aba Plano das Configurações (pedido do
   dono, 30/11/2026). A `MeuPlanoPage` ainda tem a sua própria cópia (estava
   com mudanças em andamento de outra conversa); dá para trocá-la por este
   componente depois. Desktop: o destaque só liga com o cursor (ou o foco do
   teclado) no botão de assinar; no celular o Pro fica destacado. */
import { useEffect, useState } from "react";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { usePlan } from "@/hooks/usePlan";
import { monthlyRenewalDisclosure } from "../../../supabase/functions/_shared/monthlyRenewal";
import { getPlanCardAction } from "@/lib/planCardAction";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import { CURVA_DOS_PLANOS, IconeBalao, PLANOS_DA_VELO } from "./dadosDosPlanos";

export const CardsDosPlanos = ({
  sandbox = false,
  origem,
}: {
  /** Conta Sandbox (admin): os botões viram "Testar no Sandbox" e o aviso de renovação some. */
  sandbox?: boolean;
  origem: string;
}) => {
  const upgradeModal = useUpgradeModal();
  const { plan: planoAtual, loading } = usePlan();
  const planoComparado = planoAtual === "go" ? "base" : planoAtual;
  const aviso = monthlyRenewalDisclosure("monthly");
  const [desktop, setDesktop] = useState(false);
  const [sobCursor, setSobCursor] = useState<VeloPaidPlanId | null>(null);
  const [comFoco, setComFoco] = useState<VeloPaidPlanId | null>(null);
  const [ultimaEntrada, setUltimaEntrada] = useState<"cursor" | "foco" | null>(null);
  const destaqueAtivo: VeloPaidPlanId | null = !desktop
    ? "pro"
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

  return (
    <section
      aria-label="Planos mensais da Velo"
      // Botões chapados como na referência (sem o acabamento global "Pilot").
      data-velo-flat-buttons=""
      className="velo-fonte-inter grid items-stretch gap-3 lg:grid-cols-3"
    >
      {PLANOS_DA_VELO.map((plano) => {
        const atual = !loading && planoComparado === plano.id;
        const destaque = destaqueAtivo === plano.id;
        const acao = getPlanCardAction(planoComparado as "gratis" | VeloPaidPlanId, plano.id, { loading, sandbox });
        const preco = VELO_PLAN_PRICES[plano.id].monthly;
        const botaoCheio = destaque && !acao.disabled;
        const mostrarAviso = !acao.disabled && aviso && !sandbox;

        return (
          <div
            key={plano.id}
            data-plan-card={plano.id}
            data-destaque={destaque ? "sim" : undefined}
            className="relative isolate flex h-full flex-col rounded-[24px] px-[5px] pb-[5px]"
          >
            {/* Fundo do destaque em camada própria: o degradê entra e sai por opacidade. */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 -z-10 rounded-[24px] ${plano.moldura} origin-center transition-[opacity,transform] duration-500 ${CURVA_DOS_PLANOS} motion-reduce:transition-opacity motion-reduce:duration-200 ${destaque ? "scale-100 opacity-100" : "scale-[0.965] opacity-0 motion-reduce:scale-100"}`}
            />
            <div className="flex h-8 shrink-0 items-center justify-center">
              <span className={`text-[12px] font-medium tracking-[-0.005em] ${plano.corDaFaixa} transition-[opacity,transform] duration-500 ${CURVA_DOS_PLANOS} motion-reduce:transition-opacity ${destaque ? "translate-y-0 opacity-100 delay-75" : "translate-y-1 opacity-0 delay-0 motion-reduce:translate-y-0"}`}>
                {plano.faixa}
              </span>
            </div>
            <article
              className={`flex flex-1 flex-col rounded-[19px] border bg-white px-5 pb-5 pt-5 transition-[border-color,box-shadow] duration-500 ${CURVA_DOS_PLANOS} ${destaque ? "border-transparent shadow-none" : "border-[#E3E7EE] hover:border-[#D2D9E4] hover:shadow-[0_14px_32px_-20px_rgba(15,23,42,0.22)]"}`}
            >
              <div className="flex min-h-[28px] items-center justify-between gap-2">
                <h3 className="flex min-w-0 items-center gap-2.5 text-[19px] font-semibold leading-7 tracking-[-0.02em] text-[#0F172A]">
                  <plano.Icone className={`h-5 w-5 shrink-0 transition-transform duration-500 ${CURVA_DOS_PLANOS} motion-reduce:transition-none ${destaque ? "scale-[1.1]" : "scale-100"}`} />
                  {plano.nome}
                </h3>
                {atual && <span className="shrink-0 rounded-full border border-[#DCE3EE] px-2.5 py-[3px] text-[11px] font-medium text-[#64748B]">Seu plano</span>}
              </div>
              <p className="mt-2 min-h-[40px] text-[13px] leading-5 text-[#64748B]">{plano.descricao}</p>

              <div className="mt-4 border-t border-[#EEF1F5]" />
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-[32px] font-semibold leading-none tracking-[-0.045em] text-[#0F172A] tabular-nums">{formatPlanPriceBRL(preco)}</span>
                <span className="text-[13px] text-[#64748B]">/mês</span>
              </div>
              <p className="mt-2 text-[12px] leading-4 text-[#8A96A8]">Cobrado todo mês</p>

              <button
                type="button"
                disabled={acao.disabled}
                aria-disabled={acao.disabled}
                onMouseEnter={() => {
                  if (desktop && !acao.disabled) {
                    setSobCursor(plano.id);
                    setUltimaEntrada("cursor");
                  }
                }}
                onMouseLeave={() => {
                  setSobCursor(null);
                  setUltimaEntrada((atualEntrada) => atualEntrada === "cursor" ? (comFoco ? "foco" : null) : atualEntrada);
                }}
                onFocus={(evento) => {
                  if (desktop && !acao.disabled && evento.currentTarget.matches(":focus-visible")) {
                    setComFoco(plano.id);
                    setUltimaEntrada("foco");
                  }
                }}
                onBlur={() => {
                  setComFoco(null);
                  setUltimaEntrada((atualEntrada) => atualEntrada === "foco" ? null : atualEntrada);
                }}
                onClick={() => {
                  if (!acao.disabled) upgradeModal.open({ defaultPlan: plano.id, origin: origem });
                }}
                // Pílula chapada de 44px; cores de borda com ! porque a regra base
                // button[class*="border"] (index.css) deixava um aro cinza no azul.
                className={`!shadow-none ![filter:none] mt-5 inline-flex h-11 w-full items-center justify-center rounded-full border px-5 text-[14px] font-medium leading-none tracking-[-0.01em] antialiased transition-[background-color,border-color,color,transform] duration-300 ${CURVA_DOS_PLANOS} motion-reduce:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
                  acao.disabled
                    ? "cursor-default !border-[#E6EAF0] bg-[#F5F7FA] text-[#97A2B3]"
                    : botaoCheio
                      ? "!border-[#1E3A8A] bg-[#1E3A8A] text-white active:!scale-[0.985]"
                      : "!border-[#DADFE7] bg-white text-[#111827] active:!scale-[0.985]"
                }`}
              >
                <span>{acao.label}</span>
                {!acao.disabled && (
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-[18px] shrink-0 items-center overflow-hidden transition-[width,margin] [transition-duration:450ms] ${CURVA_DOS_PLANOS} motion-reduce:transition-none ${botaoCheio ? "ml-2 w-[18px]" : "ml-0 w-0"}`}
                  >
                    <IconeBalao
                      className={`h-[18px] w-[18px] shrink-0 transition-[opacity,transform] [transition-duration:600ms] ${CURVA_DOS_PLANOS} motion-reduce:transition-opacity motion-reduce:[transition-duration:200ms] ${botaoCheio ? "opacity-100 [transform:none] [transition-delay:120ms]" : "opacity-0 [transform:translateY(12px)] [transition-delay:0ms] motion-reduce:[transform:none]"}`}
                    />
                  </span>
                )}
              </button>

              <div className="mt-5 border-t border-[#EEF1F5]" />
              <h4 className="mt-4 text-[13px] font-semibold leading-5 text-[#0F172A]">{plano.tituloDaLista}</h4>
              <ul className="mt-3 flex-1 space-y-3">
                {plano.recursos.map(({ Icone, texto }) => (
                  <li key={texto} className="flex items-start gap-2.5 text-[13px] leading-[19px] text-[#475569]">
                    <Icone className="mt-[2px] h-[15px] w-[15px] shrink-0 text-[#94A3B8]" strokeWidth={1.6} aria-hidden="true" />
                    <span>{texto}</span>
                  </li>
                ))}
              </ul>
              {mostrarAviso && (
                <p className="mt-5 border-t border-[#EEF1F5] pt-3 text-[11px] leading-4 text-[#8A96A8]">
                  {aviso.text}{" "}
                  <a href={aviso.cancelPath} target="_blank" rel="noopener noreferrer" className="font-medium text-[#64748B] underline underline-offset-2 hover:text-[#1E3A8A] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB]">Como cancelar</a>
                </p>
              )}
            </article>
          </div>
        );
      })}
    </section>
  );
};
