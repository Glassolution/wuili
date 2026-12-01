import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { BellIcon, Cog6ToothIcon, QuestionMarkCircleIcon, StarIcon } from "@heroicons/react/20/solid";
import NotificacoesPopover from "@/components/dashboard/NotificacoesPopover";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { useContaNoPainel } from "@/lib/contaNoPainel";
import { useFimDoTeste } from "@/lib/prazoDoTeste";
import { ROTA_DO_SUPORTE } from "@/lib/tiloSuporte";

const BARRA_CSS = `
.velo-topo-botao { transition: background-color 150ms ease-out, color 150ms ease-out; }
.velo-topo-botao:hover { background: rgba(24,24,27,0.06) !important; color: #3F3F46 !important; }
.velo-topo-botao:focus-visible { outline: none; box-shadow: 0 0 0 2px rgba(37,99,235,0.45) !important; }
.velo-topo-sino { position: relative; color: #8E8E93; }
.velo-topo-sino:hover { color: #3F3F46; }
.velo-topo-sino > div > button:first-child {
  width: 38px; height: 38px; border-radius: 10px; background: transparent;
  transition: background-color 150ms ease-out;
}
.velo-topo-sino > div > button:first-child:hover { background: rgba(24,24,27,0.06); }
.velo-topo-sino > div > button:first-child > svg { opacity: 0; }
.velo-topo-sino > div > button:first-child > span { right: 8px; top: 7px; width: 8px; height: 8px; --tw-ring-color: #F7F7F8; }
.velo-topo-upgrade { transition: background-color 150ms ease-out, box-shadow 150ms ease-out; }
.velo-topo-upgrade:hover { background: #FAFAFA !important; box-shadow: 0 1px 3px rgba(17,17,20,0.10) !important; }
.velo-topo-upgrade:focus-visible { outline: none; box-shadow: 0 0 0 2px rgba(37,99,235,0.45) !important; }
`;

// Só o ícone, cheio e cinza: sem borda nem fundo (o fundo aparece no hover).
// 38px de área de clique, ícone de 22px e 8px entre um e outro (proporção da referência).
const ESTILO_BOTAO = {
  width: 38,
  height: 38,
  borderRadius: 10,
  border: 0,
  background: "transparent",
  color: "#8E8E93",
  boxShadow: "none",
} as const;

const BotaoDoTopo = ({ rotulo, onClick, children }: { rotulo: string; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-label={rotulo}
    title={rotulo}
    onClick={onClick}
    className="velo-topo-botao grid shrink-0 place-items-center"
    style={ESTILO_BOTAO}
  >
    {children}
  </button>
);

const BarraDoTopo = ({ emProjetos = false }: { emProjetos?: boolean }) => {
  const navigate = useNavigate();
  const upgradeModal = useUpgradeModal();
  const { plano } = useContaNoPainel();
  const fimDoTeste = useFimDoTeste();
  const emTeste = fimDoTeste !== null && new Date(fimDoTeste).getTime() > Date.now();
  const temTopo = plano === "business" && !emTeste;

  return (
    <div className={`velo-fonte-inter flex h-12 shrink-0 items-center justify-end gap-2 ${emProjetos ? "velo-projetos-topbar" : "pr-8"}`}>
      <style>{BARRA_CSS}</style>

      {/* Notificações: o popover é o de sempre; o sino dele fica invisível e o sino
          cheio da referência é desenhado por cima (o pontinho continua). */}
      <div className="velo-topo-sino shrink-0" title="Notificações">
        <NotificacoesPopover variante="redondo" />
        <BellIcon aria-hidden="true" className="pointer-events-none absolute left-[8px] top-[8px] h-[22px] w-[22px]" />
      </div>
      <BotaoDoTopo
        rotulo={emProjetos ? "Suporte" : "Central de ajuda"}
        onClick={() => navigate(emProjetos ? ROTA_DO_SUPORTE : "/dashboard/ajuda")}
      >
        <QuestionMarkCircleIcon className="h-[22px] w-[22px]" />
      </BotaoDoTopo>
      <BotaoDoTopo rotulo="Configurações" onClick={() => navigate("/dashboard/configuracoes")}>
        <Cog6ToothIcon className="h-[22px] w-[22px]" />
      </BotaoDoTopo>

      {/* Pílula "Upgrade" da referência: some só para quem já está no Business pago. */}
      {!temTopo ? (
        <button
          type="button"
          onClick={() => upgradeModal.open({ origin: "barra-do-topo" })}
          className="velo-topo-upgrade ml-2 flex h-[36px] shrink-0 items-center gap-2 rounded-full pl-3.5 pr-4 text-[14px] font-semibold text-[#18181B]"
          style={{ background: "#FFFFFF", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(17,17,20,0.06)" }}
        >
          <StarIcon aria-hidden="true" className="h-4 w-4" />
          Upgrade
        </button>
      ) : null}
    </div>
  );
};

export default BarraDoTopo;
