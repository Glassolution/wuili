import { Check, Infinity as Infinito, PackageOpen, ShieldCheck, Truck } from "lucide-react";
import { useLandingStats } from "@/hooks/useLandingStats";
import { linkDoWhatsApp } from "@/lib/contatoSuporte";
import { PLAN_LIMITS } from "@/lib/planLimits";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import BotaoAssinar from "./BotaoAssinar";
import { MEDIDORES, ORDEM, PLANOS, POPPINS, RECURSOS, valorDoLimite } from "./dadosDaTela";

const ETIQUETA = "mx-auto flex h-[22px] w-fit min-w-[98px] items-center justify-center rounded-full px-4 text-[11px] font-medium uppercase tracking-[0.07em]";
const VALOR = `${POPPINS} mt-1.5 whitespace-nowrap text-center text-[36px] leading-[1.2] tracking-[-0.02em] md:text-[29px] xl:text-[36px]`;

type Props = { escolhendo: VeloPaidPlanId | null; aoEscolher: (id: VeloPaidPlanId) => void };

const Plano = ({ id, escolhendo, aoEscolher }: Props & { id: VeloPaidPlanId }) => (
  <article
    aria-labelledby={`plano-${id}`}
    className={`relative flex flex-col px-6 max-md:py-9 md:px-4 lg:px-5 xl:px-8 ${id === ORDEM[0] ? "max-md:pt-0" : "paywall-divisa"}`}
  >
    <h2 id={`plano-${id}`} className={`${ETIQUETA} bg-white text-[#111]`}>{PLANOS[id].nome}</h2>
    <p className="mt-8 text-center text-[14px] leading-5 text-[#333]">{PLANOS[id].chamada}</p>
    <p className={`${VALOR} text-[#111]`}>
      {formatPlanPriceBRL(VELO_PLAN_PRICES[id].monthly)}
      <span className="text-[17px] tracking-normal">/mês</span>
    </p>

    <ul className="mt-5 space-y-3">
      {RECURSOS.map(({ rotulo, campo }) => {
        const incluido = !campo || PLAN_LIMITS[id][campo];
        // No celular os planos ficam um embaixo do outro: só o que está incluído aparece.
        return (
          <li
            key={rotulo}
            className={`flex items-center gap-2.5 text-[15px] leading-5 md:text-[14px] xl:text-[15px] ${incluido ? "text-[#111]" : "text-[#707070] max-md:hidden"}`}
          >
            <span aria-hidden="true" className={`flex size-4 shrink-0 items-center justify-center rounded-full ${incluido ? "bg-[#2563EB] text-white" : "bg-[#DCDCDC]"}`}>
              {incluido && <Check size={11} strokeWidth={3} />}
            </span>
            {rotulo}
            {!incluido && <span className="sr-only"> (não incluído)</span>}
          </li>
        );
      })}
    </ul>

    <ul className="mb-8 mt-8 space-y-[7px] text-[14px] leading-[18px] text-[#111] md:text-[13px]">
      {MEDIDORES.map(({ campo, noCartao }) => (
        <li key={campo} className="flex items-center gap-1.5">
          {PLAN_LIMITS[id][campo] === null ? (
            <>
              <Infinito size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">Sem limite de</span>
            </>
          ) : (
            valorDoLimite(campo, id)
          )}{" "}
          {noCartao}
        </li>
      ))}
    </ul>

    <div className="mt-auto">
      <BotaoAssinar id={id} escolhendo={escolhendo} aoEscolher={aoEscolher} />
    </div>
  </article>
);

const PainelDePlanos = (props: Props) => {
  // Só números do banco; sem eles, a frase sai sem o número.
  const { produtos, assinantesAtivos } = useLandingStats();
  const motivos = [
    { Icone: ShieldCheck, titulo: "Reembolso", texto: "Use o painel completo. Se não for para você, peça o reembolso da assinatura nesse prazo." },
    { Icone: PackageOpen, titulo: "Sem comprar estoque", texto: "Você paga o fornecedor só depois que o cliente compra de você." },
    {
      Icone: Truck,
      titulo: "Fornecedores brasileiros",
      texto: `O fornecedor embala e envia.${produtos ? ` São ${produtos.toLocaleString("pt-BR")} produtos no catálogo.` : ""}`,
    },
  ];
  const rodape = ["Pix ou cartão", "Sem fidelidade", assinantesAtivos ? `${assinantesAtivos.toLocaleString("pt-BR")} lojistas ativos` : ""].filter(Boolean);

  return (
    <div className="isolate grid lg:grid-cols-[minmax(0,2.44fr)_minmax(0,1fr)]">
      <div className="z-10 rounded-[16px] bg-[#F5F5F5] pb-8 pt-7 lg:mt-[13px]">
        <div className="grid md:grid-cols-3">
          {ORDEM.map((id) => (
            <Plano key={id} id={id} {...props} />
          ))}
        </div>
        <p className="flex flex-wrap justify-center gap-x-1.5 px-2 text-[12px] leading-5 text-[#333] md:mt-6 md:gap-x-2 md:text-[13px]">
          {rodape.map((item, indice) => (
            <span key={item} className="whitespace-nowrap">
              {indice > 0 && <span aria-hidden="true" className="mr-1.5 md:mr-2">·</span>}
              {item}
            </span>
          ))}
        </p>
      </div>

      <aside
        aria-label="Garantia de 7 dias"
        className="paywall-escuro relative flex flex-col px-6 pb-9 pt-10 text-white lg:mb-[13px] lg:px-6 lg:pb-[63px] lg:pt-[41px] xl:px-9"
      >
        <p className={`${ETIQUETA} border border-[#5C5C5C]`}>Garantia</p>
        <p className="mt-8 text-center text-[14px] leading-5">Não era para você?</p>
        <p className={VALOR}>
          7 dias<span className="text-[17px] tracking-normal"> para decidir</span>
        </p>
        <ul className="mb-9 mt-5 grid gap-7 md:max-lg:grid-cols-3 md:max-lg:gap-6">
          {motivos.map(({ Icone, titulo, texto }) => (
            <li key={titulo}>
              <h3 className="flex items-center gap-2 text-[15px] font-normal leading-5">
                <Icone size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-[#6B9BFF]" />
                {titulo}
              </h3>
              <p className="mt-2 text-[13px] leading-[18px] text-[#B5B5B5]">{texto}</p>
            </li>
          ))}
        </ul>
        <a
          href={linkDoWhatsApp("Olá! Tenho uma dúvida sobre os planos da Velo.")}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-auto flex h-[46px] w-full items-center justify-center rounded-[6px] border border-[#5C5C5C] bg-black px-6 text-[15px] font-medium transition-colors hover:border-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:max-lg:mx-auto md:max-lg:w-fit"
        >
          Falar no WhatsApp
        </a>
      </aside>
    </div>
  );
};

export default PainelDePlanos;
