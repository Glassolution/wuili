/*
  Medição e links do funil de vendas /vender (01/12/2026).

  Cada etapa vista vai para o GTM (`window.dataLayer`, evento `vender_etapa`),
  para o GA4 (se ligado) e para o Pixel da Meta da Velo como evento
  personalizado `FunilVenderEtapa`. Assim dá para ver no Gerenciador onde as
  pessoas param. O clique no plano conta como `Lead` (o mesmo evento dos
  botões de cadastro da landing). PageView, CompleteRegistration,
  InitiateCheckout e Purchase continuam saindo de onde já saíam.

  Desde 03/12/2026 as mesmas três medidas também vão para o nosso banco
  (landing_events, via rpc_signup_track): `vender_etapa` (detail = id da
  etapa), `vender_vsl` (detail = 0/25/50/75/100) e `vender_plano` (detail =
  plano). É o que alimenta a aba "Página de vendas" do Rastreio no admin.
*/
import { validateCoupon } from "./coupons";
import { medirMetaVelo, metaVeloCliqueCadastro } from "./veloMetaPixel";
import { trackSignup } from "./signupFunnel";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "./planPricing";

type Janela = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

function enviar(evento: string, params: Record<string, string | number>) {
  if (typeof window === "undefined") return;
  const janela = window as Janela;
  try {
    janela.dataLayer = janela.dataLayer ?? [];
    janela.dataLayer.push({ event: evento, ...params });
    janela.gtag?.("event", evento, params);
  } catch {
    // Medição nunca interrompe o funil.
  }
}

export function medirEtapaDoFunil(numero: number, nome: string): void {
  enviar("vender_etapa", { etapa: numero, nome });
  medirMetaVelo("FunilVenderEtapa", { etapa: numero, nome }, true);
  trackSignup("vender_etapa", nome);
}

/** Quanto da VSL a pessoa assistiu: 0 (deu play), 25, 50, 75 e 100%. */
export function medirVsl(porcento: number): void {
  enviar("vender_vsl", { porcento });
  medirMetaVelo("FunilVenderVsl", { porcento }, true);
  trackSignup("vender_vsl", String(porcento));
}

export function medirEscolhaDoPlano(plano: VeloPaidPlanId): void {
  enviar("vender_plano_escolhido", { plano });
  metaVeloCliqueCadastro(`vender_${plano}`);
  trackSignup("vender_plano", plano);
}

/*
  Voucher do funil (etapas "benefícios" e "resgate"): só a 1ª mensalidade, nos
  dois planos: Pro R$ 49,90 em vez de R$ 89,90 (~44%) e Base R$ 34,93 em vez de
  R$ 49,90 (30%, de volta a pedido do dono em 02/12/2026). O código existe
  em `src/lib/coupons.ts` e em `supabase/functions/_shared/coupons.ts`; quem dá o
  desconto de verdade é a `validapay-checkout` (manda o desconto para a ValidaPay
  na 1ª cobrança). Vai no link do checkout e também fica guardado na aba, para
  sobreviver a um cadastro pelo Google que perca o `next`.
*/
export const VOUCHER_DO_FUNIL = { codigo: "PRIMEIROACESSO", porcento: 44, planos: ["base", "pro"] } as const;

/** 1ª mensalidade com o voucher, pela mesma conta do servidor; null se o cupom não vale mais. */
export function primeiraMensalidadeComVoucher(plano: VeloPaidPlanId): number | null {
  const conta = validateCoupon(VOUCHER_DO_FUNIL.codigo, plano, "monthly", VELO_PLAN_PRICES[plano].monthly);
  return conta.ok ? conta.total : null;
}

/** "R$ 49,90": o Pro no 1º mês com o voucher (para os textos do voucher). */
export const proComVoucher = () => formatPlanPriceBRL(primeiraMensalidadeComVoucher("pro") ?? VELO_PLAN_PRICES.pro.monthly);

/** "R$ 34,93": o Base no 1º mês com o voucher. */
export const baseComVoucher = () => formatPlanPriceBRL(primeiraMensalidadeComVoucher("base") ?? VELO_PLAN_PRICES.base.monthly);
const CHAVE_DO_VOUCHER = "velo_voucher_funil";

export function guardarVoucherDoFunil(): void {
  try {
    sessionStorage.setItem(CHAVE_DO_VOUCHER, VOUCHER_DO_FUNIL.codigo);
  } catch {
    // Sem sessionStorage o voucher segue só pelo link.
  }
}

/** Cupom pedido para o checkout: o do link (`?cupom=`) ou o voucher guardado na aba. */
export function cupomDoCheckout(doLink: string | null): string | null {
  if (doLink?.trim()) return doLink.trim();
  try {
    return sessionStorage.getItem(CHAVE_DO_VOUCHER);
  } catch {
    return null;
  }
}

/** Checkout do plano, já no passo de pagamento (Base e Pro levam o voucher do funil). */
export const checkoutDoPlano = (plano: VeloPaidPlanId) =>
  `/checkout?plan=${plano}&step=payment${(VOUCHER_DO_FUNIL.planos as readonly string[]).includes(plano) ? `&cupom=${VOUCHER_DO_FUNIL.codigo}` : ""}`;

/**
 * Cria a conta e volta direto para o checkout do plano. Quem já está logado
 * passa reto pela tela de cadastro (a LoginPage redireciona para o `next`).
 */
export const cadastroComPlano = (plano: VeloPaidPlanId) =>
  `/cadastro?next=${encodeURIComponent(checkoutDoPlano(plano))}`;

export const entrarComPlano = (plano: VeloPaidPlanId) =>
  `/login?next=${encodeURIComponent(checkoutDoPlano(plano))}`;
