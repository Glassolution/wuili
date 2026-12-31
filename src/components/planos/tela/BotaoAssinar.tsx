import { Loader2 } from "lucide-react";
import type { VeloPaidPlanId } from "@/lib/planPricing";
import { DESTAQUE, PLANOS } from "./dadosDaTela";
import "./PainelDePlanos.css";

type Props = {
  id: VeloPaidPlanId;
  escolhendo: VeloPaidPlanId | null;
  aoEscolher: (id: VeloPaidPlanId) => void;
  compacto?: boolean;
};

const BotaoAssinar = ({ id, escolhendo, aoEscolher, compacto = false }: Props) => (
  <button
    type="button"
    onClick={() => aoEscolher(id)}
    disabled={escolhendo !== null}
    aria-label={`Assinar o plano ${PLANOS[id].nome}`}
    data-destaque={id === DESTAQUE}
    className={`paywall-botao flex w-full items-center justify-center gap-2 rounded-[6px] font-medium disabled:cursor-wait focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
      compacto ? "h-11 text-[14px]" : "h-[46px] text-[15px]"
    } ${escolhendo !== null && escolhendo !== id ? "opacity-60" : ""}`}
  >
    {escolhendo === id ? (
      <>
        <Loader2 size={17} className="animate-spin" aria-hidden="true" />
        Abrindo pagamento…
      </>
    ) : (
      `Assinar ${PLANOS[id].nome}`
    )}
  </button>
);

export default BotaoAssinar;
