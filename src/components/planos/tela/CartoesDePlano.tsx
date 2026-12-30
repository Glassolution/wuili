import { ArrowDown, ArrowRight, Check, Loader2 } from "lucide-react";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import { DESTAQUE, MEDIDORES, ORDEM, PLANOS, preenchimento, valorDoLimite } from "./dadosDaTela";
import "./CartoesDePlano.css";

const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";

export const CORES: Record<VeloPaidPlanId, { barra: string; texto: string; check: string }> = {
  base: { barra: "bg-[#586E8D]", texto: "text-[#04204F]", check: "text-[#586E8D]" },
  pro: { barra: "bg-[linear-gradient(90deg,#0066E6,#048AD4)]", texto: "text-[#0B57D0]", check: "text-[#0B66E4]" },
  business: { barra: "bg-[linear-gradient(90deg,#00807B,#00A39C)]", texto: "text-[#00706B]", check: "text-[#00807B]" },
};

export const Barra = ({ id, campo }: { id: VeloPaidPlanId; campo: (typeof MEDIDORES)[number]["campo"] }) => (
  <span aria-hidden="true" className="plano-trilho mt-[9px] block h-[6px] w-full overflow-hidden rounded-full">
    <span className={`plano-barra block h-full rounded-full ${CORES[id].barra}`} style={{ width: `${preenchimento(campo, id)}%` }} />
  </span>
);

type BotaoProps = {
  id: VeloPaidPlanId;
  escolhendo: VeloPaidPlanId | null;
  aoEscolher: (id: VeloPaidPlanId) => void;
  compacto?: boolean;
};

export const BotaoAssinar = ({ id, escolhendo, aoEscolher, compacto = false }: BotaoProps) => {
  const destaque = id === DESTAQUE;
  return (
    <button
      type="button"
      onClick={() => aoEscolher(id)}
      disabled={escolhendo !== null}
      aria-label={`Assinar o plano ${PLANOS[id].nome}`}
      data-destaque={destaque}
      className={`plano-botao flex w-full items-center justify-center gap-2 rounded-[8px] font-semibold disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B66E4] ${
        compacto ? "h-11 text-[14px]" : "h-12 text-[16px]"
      } ${escolhendo !== null && escolhendo !== id ? "opacity-60" : ""}`}
    >
      {escolhendo === id ? (
        <>
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          Abrindo pagamento…
        </>
      ) : (
        <>
          Assinar {PLANOS[id].nome}
          {destaque && !compacto && <ArrowRight size={16} strokeWidth={2.25} aria-hidden="true" />}
        </>
      )}
    </button>
  );
};

const CartaoDePlano = ({ id, escolhendo, aoEscolher }: Omit<BotaoProps, "compacto">) => {
  const plano = PLANOS[id];
  const destaque = id === DESTAQUE;
  return (
    <article
      aria-labelledby={`plano-${id}`}
      data-destaque={destaque}
      className="plano-moldura flex rounded-[23px] p-[9px]"
    >
      <div className="plano-miolo relative flex w-full flex-col rounded-[14px] bg-white px-5 pb-6 pt-[30px] sm:px-6">
        {destaque && (
          <span className="plano-etiqueta absolute right-0 top-0 rounded-bl-[11px] rounded-tr-[13px] px-3.5 py-[5px] text-[11px] font-bold uppercase leading-[15px] tracking-[0.08em] text-[#0B4FC4]">
            Mais escolhido
          </span>
        )}
        <h2 id={`plano-${id}`} className={`${POPPINS} text-[24px] font-semibold leading-none tracking-[-0.02em] text-[#04204F]`}>{plano.nome}</h2>
        <p className="mt-3 text-[15px] leading-[21px] text-[#4A5C7A] lg:min-h-[63px] xl:min-h-[42px]">{plano.frase}</p>
        <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5 text-[#04204F]">
          <span className={`${POPPINS} whitespace-nowrap text-[39px] font-semibold leading-[1.15] tracking-[-0.035em] lg:text-[33px] xl:text-[39px]`}>
            {formatPlanPriceBRL(VELO_PLAN_PRICES[id].monthly)}
          </span>
          <span className="text-[15px] text-[#4A5C7A]">/mês</span>
        </p>
        <p className="mt-1.5 text-[14px] leading-5 text-[#4A5C7A]">
          Cobrado todo mês, <strong className="font-semibold text-[#04204F]">sem fidelidade</strong>
        </p>
        <div className="mt-6">
          <BotaoAssinar id={id} escolhendo={escolhendo} aoEscolher={aoEscolher} />
        </div>

        <dl className="mt-5 space-y-[15px] border-t border-[#E3E9F1] pt-5">
          {MEDIDORES.map((medidor) => (
            <div key={medidor.campo}>
              <div className="flex items-baseline justify-between gap-3 text-[15px] leading-[21px]">
                <dt className="text-[#33476A]">{medidor.rotulo}</dt>
                <dd className={`whitespace-nowrap font-semibold ${CORES[id].texto}`}>{valorDoLimite(medidor.campo, id, medidor.unidade)}</dd>
              </div>
              <Barra id={id} campo={medidor.campo} />
            </div>
          ))}
        </dl>

        <h3 className="mt-[22px] border-t border-[#E3E9F1] pt-[18px] text-[12px] font-semibold uppercase leading-4 tracking-[0.06em] text-[#4A5C7A]">{plano.tituloDaLista}</h3>
        <ul className="mt-3 space-y-2.5">
          {plano.itens.map((item) => (
            <li key={item} className="flex gap-3 text-[15px] leading-[21px] text-[#33476A]">
              <Check size={16} strokeWidth={2.5} aria-hidden="true" className={`mt-[3px] shrink-0 ${CORES[id].check}`} />
              {item}
            </li>
          ))}
        </ul>
        <a
          href="#comparar"
          className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 self-start pt-5 text-[15px] font-semibold text-[#0B57D0] hover:underline"
        >
          Comparar todos os recursos
          <ArrowDown size={16} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
};

const CartoesDePlano = (props: Omit<BotaoProps, "compacto" | "id">) => (
  <div className="grid gap-6 lg:grid-cols-3 lg:gap-5 xl:gap-[22px]">
    {ORDEM.map((id) => (
      <CartaoDePlano key={id} id={id} {...props} />
    ))}
  </div>
);

export default CartoesDePlano;
