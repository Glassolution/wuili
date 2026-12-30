import { ArrowDown, ArrowRight, Check, Loader2 } from "lucide-react";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import { DESTAQUE, MEDIDORES, ORDEM, PLANOS, preenchimento, valorDoLimite } from "./dadosDaTela";

export const CORES: Record<VeloPaidPlanId, { barra: string; texto: string; check: string }> = {
  base: { barra: "bg-[#64748B]", texto: "text-[#0B1B3F]", check: "text-[#64748B]" },
  pro: { barra: "bg-[linear-gradient(90deg,#1D4ED8,#3B82F6)]", texto: "text-[#1D4ED8]", check: "text-[#2563EB]" },
  business: { barra: "bg-[linear-gradient(90deg,#0B1B3F,#1E3A8A)]", texto: "text-[#1E3A8A]", check: "text-[#1E3A8A]" },
};

export const Barra = ({ id, campo }: { id: VeloPaidPlanId; campo: (typeof MEDIDORES)[number]["campo"] }) => (
  <span aria-hidden="true" className="mt-2 block h-[6px] w-full overflow-hidden rounded-full bg-[#E6ECF5]">
    <span className={`block h-full rounded-full ${CORES[id].barra}`} style={{ width: `${preenchimento(campo, id)}%` }} />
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
      className={`flex w-full items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,border-color,transform] active:scale-[0.99] disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${
        compacto ? "h-11 text-[14px]" : "h-[54px] text-[16px]"
      } ${
        destaque
          ? "bg-[#2563EB] text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.55)] hover:bg-[#1D4ED8]"
          : "border border-[#CBD5E5] bg-white text-[#0B1B3F] hover:border-[#94A3B8] hover:bg-[#F8FAFD]"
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
          {destaque && !compacto && <ArrowRight size={18} aria-hidden="true" />}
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
      className={`flex rounded-[28px] p-[9px] ${
        destaque
          ? "bg-[linear-gradient(160deg,#93C5FD_0%,#BFDBFE_35%,#60A5FA_100%)] shadow-[0_24px_60px_-20px_rgba(37,99,235,0.45)]"
          : "bg-[linear-gradient(160deg,#DCE9FD_0%,#EDF3FE_50%,#D9E6FC_100%)] shadow-[0_20px_50px_-26px_rgba(30,58,138,0.35)]"
      }`}
    >
      <div className="relative flex w-full flex-col rounded-[20px] bg-white px-5 pb-7 pt-8 sm:px-7">
        {destaque && (
          <span className="absolute right-0 top-0 rounded-bl-[14px] rounded-tr-[20px] bg-[#E4EEFF] px-4 py-2 text-[12px] font-semibold text-[#1D4ED8]">
            Mais escolhido
          </span>
        )}
        <h2 id={`plano-${id}`} className="text-[26px] font-semibold leading-none tracking-[-0.02em] text-[#0B1B3F]">{plano.nome}</h2>
        <p className="mt-3 text-[15px] leading-[1.45] text-[#52627C] lg:min-h-[44px]">{plano.frase}</p>
        <p className="mt-6 flex flex-wrap items-baseline gap-x-2 text-[#0B1B3F]">
          <span className="text-[40px] font-semibold leading-none tracking-[-0.035em] tabular-nums lg:text-[36px] xl:text-[42px]">
            {formatPlanPriceBRL(VELO_PLAN_PRICES[id].monthly)}
          </span>
          <span className="text-[15px] text-[#52627C]">/mês</span>
        </p>
        <p className="mt-2 text-[14px] text-[#52627C]">Cobrado todo mês, sem fidelidade</p>
        <div className="mt-6">
          <BotaoAssinar id={id} escolhendo={escolhendo} aoEscolher={aoEscolher} />
        </div>

        <dl className="mt-7 space-y-[18px] border-t border-[#E6ECF5] pt-6">
          {MEDIDORES.map((medidor) => (
            <div key={medidor.campo}>
              <div className="flex items-baseline justify-between gap-3 text-[15px]">
                <dt className="text-[#41506A]">{medidor.rotulo}</dt>
                <dd className={`whitespace-nowrap font-semibold ${CORES[id].texto}`}>{valorDoLimite(medidor.campo, id, medidor.unidade)}</dd>
              </div>
              <Barra id={id} campo={medidor.campo} />
            </div>
          ))}
        </dl>

        <h3 className="mt-7 border-t border-[#E6ECF5] pt-6 text-[14px] font-semibold text-[#0B1B3F]">{plano.tituloDaLista}</h3>
        <ul className="mt-4 space-y-3">
          {plano.itens.map((item) => (
            <li key={item} className="flex gap-3 text-[15px] leading-[1.45] text-[#41506A]">
              <Check size={18} strokeWidth={2.4} aria-hidden="true" className={`mt-[2px] shrink-0 ${CORES[id].check}`} />
              {item}
            </li>
          ))}
        </ul>
        <a
          href="#comparar"
          className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 self-start pt-6 text-[15px] font-semibold text-[#1D4ED8] hover:underline"
        >
          Comparar todos os recursos
          <ArrowDown size={16} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
};

const CartoesDePlano = (props: Omit<BotaoProps, "compacto" | "id">) => (
  <div className="grid gap-6 lg:grid-cols-3 lg:gap-5 xl:gap-7">
    {ORDEM.map((id) => (
      <CartaoDePlano key={id} id={id} {...props} />
    ))}
  </div>
);

export default CartoesDePlano;
