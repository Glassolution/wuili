import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { PLAN_LIMITS } from "@/lib/planLimits";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import BotaoAssinar from "./BotaoAssinar";
import { DESTAQUE, GRUPOS_DA_TABELA, ORDEM, PLANOS, POPPINS, preenchimento, temDiferenca, valorDoLimite, type LinhaDaTabela } from "./dadosDaTela";

const fundo = (id: VeloPaidPlanId) => (id === DESTAQUE ? "bg-[#F5F5F5]" : "");
// No celular o nome do recurso ocupa a linha de cima e os três planos ficam lado a lado.
const COLUNAS = "grid grid-cols-3 md:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]";

const Celula = ({ linha, id }: { linha: LinhaDaTabela; id: VeloPaidPlanId }) => {
  if (linha.tipo === "numero") {
    return (
      <>
        <span className="text-[13px] font-medium leading-tight text-[#111] sm:text-[15px]">
          {valorDoLimite(linha.campo, id, linha.unidade)}
        </span>
        <span aria-hidden="true" className="mt-2 block h-1 w-full overflow-hidden rounded-full bg-[#DEDEDE]">
          <span className="block h-full rounded-full bg-[#2563EB]" style={{ width: `${preenchimento(linha.campo, id)}%` }} />
        </span>
      </>
    );
  }
  const incluido = linha.tipo === "todos" || PLAN_LIMITS[id][linha.campo];
  return incluido ? (
    <>
      <span aria-hidden="true" className="flex size-[18px] items-center justify-center rounded-full bg-[#2563EB] text-white">
        <Check size={12} strokeWidth={3} />
      </span>
      <span className="sr-only">Incluído</span>
    </>
  ) : (
    <>
      <Minus size={20} className="text-[#9A9A9A]" aria-hidden="true" />
      <span className="sr-only">Não incluído</span>
    </>
  );
};

type Props = { escolhendo: VeloPaidPlanId | null; aoEscolher: (id: VeloPaidPlanId) => void };

const TabelaDeComparacao = ({ escolhendo, aoEscolher }: Props) => {
  const [soDiferencas, setSoDiferencas] = useState(false);
  const grupos = GRUPOS_DA_TABELA.map((grupo) => ({
    ...grupo,
    linhas: soDiferencas ? grupo.linhas.filter(temDiferenca) : grupo.linhas,
  })).filter((grupo) => grupo.linhas.length > 0);

  return (
    <section id="comparar" className="scroll-mt-20 border-t border-[#E8E8E8] bg-white">
      <div className="mx-auto max-w-[1240px] px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className={`${POPPINS} text-[30px] font-normal leading-[1.15] tracking-[-0.02em] text-[#111] sm:text-[40px]`}>Compare os planos</h2>
            <p className="mt-3 text-[16px] text-[#5C5C5C] sm:text-[17px]">Todos abrem o painel completo. O que muda é a capacidade.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={soDiferencas}
            onClick={() => setSoDiferencas((valor) => !valor)}
            className="flex min-h-[44px] items-center gap-3 self-start rounded-lg text-[15px] font-medium text-[#111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-4 md:self-auto"
          >
            <span aria-hidden="true" className={`flex h-[26px] w-[46px] items-center rounded-full p-[3px] transition-colors ${soDiferencas ? "bg-[#2563EB]" : "bg-[#9A9A9A]"}`}>
              <span className={`h-5 w-5 rounded-full bg-white transition-transform ${soDiferencas ? "translate-x-5" : ""}`} />
            </span>
            Mostrar só as diferenças
          </button>
        </div>

        <div role="table" aria-label="Comparação dos planos da Velo" className="mt-8">
          <div role="rowgroup" className="sticky top-12 z-20 bg-white shadow-[0_14px_18px_-18px_rgba(11,27,63,0.45)]">
            <div role="row" className={`${COLUNAS} border-b border-[#DCDCDC]`}>
              <span role="columnheader" className="hidden items-end pb-5 text-[14px] font-medium text-[#5C5C5C] md:flex">Recursos</span>
              {ORDEM.map((id) => (
                <div
                  key={id}
                  role="columnheader"
                  className={`border-t-2 px-2 pb-3 pt-3 sm:px-5 sm:pb-5 sm:pt-4 ${fundo(id)} ${id === DESTAQUE ? "border-[#2563EB]" : "border-transparent"}`}
                >
                  <div className="flex flex-col gap-0.5 lg:flex-row lg:items-baseline lg:justify-between lg:gap-3">
                    <span className="text-[16px] font-semibold text-[#111] sm:text-[19px]">{PLANOS[id].nome}</span>
                    <span className="text-[13px] font-medium text-[#444] sm:text-[15px]">
                      {formatPlanPriceBRL(VELO_PLAN_PRICES[id].monthly)}
                      <span className="hidden sm:inline">/mês</span>
                    </span>
                  </div>
                  <div className="mt-3 hidden md:block">
                    <BotaoAssinar id={id} escolhendo={escolhendo} aoEscolher={aoEscolher} compacto />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {grupos.map((grupo) => (
            <div key={grupo.titulo} role="rowgroup" aria-label={grupo.titulo}>
              <h3 className="border-b border-[#DCDCDC] pb-4 pt-10 text-[18px] font-medium text-[#111]">{grupo.titulo}</h3>
              {grupo.linhas.map((linha) => (
                <div key={linha.rotulo} role="row" className={`${COLUNAS} border-b border-[#E8E8E8]`}>
                  <span role="rowheader" className="col-span-3 pt-4 text-[15px] text-[#444] md:col-span-1 md:self-center md:py-5 md:text-[16px]">
                    {linha.rotulo}
                  </span>
                  {ORDEM.map((id) => (
                    <span key={id} role="cell" className={`flex min-h-[56px] flex-col justify-center px-2 py-3 sm:px-5 md:min-h-[76px] ${fundo(id)}`}>
                      <Celula linha={linha} id={id} />
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default TabelaDeComparacao;
