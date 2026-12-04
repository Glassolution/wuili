import { VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import { quandoViuOFunil } from "@/lib/entradaDoFunil";
import { escolheuPlanoNoFunil } from "@/lib/compraPeloFunil";

/*
  Oferta de boas-vindas: 15% no plano ANUAL (Base, Pro e Business), só na
  primeira cobrança, para conta criada há menos de 48 horas que nunca pagou e
  que chegou pela landing (pedido do dono, 02/12/2026; antes 30% para todos).
  Quem passou pela página de vendas `/vender` não vê esta oferta: lá o desconto
  é o voucher PRIMEIROACESSO do mensal. "Passou pelo /vender" = viu o funil neste
  aparelho (`velo_funil_visto`) ou escolheu um plano nele (`velo_funil_escolheu_plano`).

  Quem aplica o desconto de verdade é o checkout (edge function
  `validapay-checkout`, cupom BOASVINDAS em `_shared/coupons.ts`, que confere a
  idade da conta e se ela já pagou; pronto em 02/12/2026). Enquanto o checkout
  publicado não aplicar o cupom, `ativa` fica false e nada aparece na interface:
  não se anuncia desconto que o checkout não cobra. Ligar só depois de testar um
  checkout anual com o cupom.

  Com a oferta valendo, o banner azul "Você está no Plano Gratuito"
  (`FreePlanBanner`, decidido no `DashboardLayout`) fica escondido; ele só
  aparece depois que a oferta acaba sem a pessoa assinar (pedido do dono, 02/12/2026).
*/
export const OFERTA_BOAS_VINDAS = {
  ativa: false,
  cupom: "BOASVINDAS",
  percentOff: 15,
  janelaHoras: 48,
  planos: ["base", "pro", "business"] as VeloPaidPlanId[],
} as const;

/*
  Prévia na conta Sandbox: o dono vê o banner e o anual com desconto mesmo com a
  oferta desligada. A compra no Sandbox é ativada sem cobrança, então não há risco
  de anunciar um preço que o checkout não cobra. A contagem de 48h começa quando
  a página carrega (a conta Sandbox é antiga e já teria passado da janela).
*/
const INICIO_DA_PREVIA = Date.now();

/** Fim da janela da oferta (ms), contado da criação da conta (ou do carregamento, na prévia). */
export const fimDaOferta = (contaCriadaEm?: string | null, previa = false) => {
  if (previa) return INICIO_DA_PREVIA + OFERTA_BOAS_VINDAS.janelaHoras * 60 * 60 * 1000;
  if (!contaCriadaEm) return null;
  const inicio = new Date(contaCriadaEm).getTime();
  if (Number.isNaN(inicio)) return null;
  return inicio + OFERTA_BOAS_VINDAS.janelaHoras * 60 * 60 * 1000;
};

/**
 * A oferta aparece para esta pessoa agora? É só a vitrine: a regra que vale é a
 * do servidor, que também confere se a conta nunca pagou nenhum plano.
 */
export const ofertaValendo = ({
  contaCriadaEm,
  jaPagou,
  agora = Date.now(),
  previa = false,
}: {
  contaCriadaEm?: string | null;
  jaPagou: boolean;
  agora?: number;
  /** Conta Sandbox: mostra a oferta para teste, mesmo desligada. */
  previa?: boolean;
}) => {
  if (!OFERTA_BOAS_VINDAS.ativa) return false;
  if (previa) return agora < (fimDaOferta(null, true) ?? 0);
  if (!OFERTA_BOAS_VINDAS.ativa || jaPagou || veioDaPaginaDeVendas(contaCriadaEm)) return false;
  const fim = fimDaOferta(contaCriadaEm);
  return fim !== null && agora < fim;
};

/** Passou pela página de vendas neste aparelho? Lá a oferta é outra (voucher do mensal). */
/*
  Só conta a visita ao /vender ligada a ESTA conta: vista no máximo 48h antes da
  criação (ou depois). Uma visita antiga no mesmo aparelho não tira o 15% de uma
  conta nova que veio pelo link normal (pedido do dono, 02/12/2026). Os dois
  descontos nunca somam: o checkout aceita um cupom por compra e os dois são de
  primeira compra (quem pagou com um não usa o outro).
*/
export const veioDaPaginaDeVendas = (contaCriadaEm?: string | null, viuEm = quandoViuOFunil()) => {
  if (typeof window === "undefined") return false;
  if (escolheuPlanoNoFunil()) return true;
  if (viuEm === null) return false;
  const criada = contaCriadaEm ? new Date(contaCriadaEm).getTime() : Number.NaN;
  if (!Number.isFinite(criada)) return true;
  return viuEm >= criada - OFERTA_BOAS_VINDAS.janelaHoras * 60 * 60 * 1000;
};

/** Preço anual com o desconto, na mesma conta do cupom no servidor. */
export const precoAnualComOferta = (plano: VeloPaidPlanId) => {
  const cheio = VELO_PLAN_PRICES[plano].annual;
  const desconto = Math.round(cheio * OFERTA_BOAS_VINDAS.percentOff) / 100;
  return Math.round((cheio - desconto) * 100) / 100;
};
