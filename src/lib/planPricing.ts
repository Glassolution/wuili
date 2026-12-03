// Preços e oferta vitalícia moram em supabase/functions/_shared/planCatalog.ts,
// compartilhados com o Tilo (que gera o texto dos planos dessas constantes).
import { VELO_PLAN_PRICES } from "../../supabase/functions/_shared/planCatalog";

export { LIFETIME_PLAN_ENABLED, VELO_PLAN_PRICES, type VeloPaidPlanId } from "../../supabase/functions/_shared/planCatalog";

export const billingCycleForPlan = (_plan: string): "monthly" => "monthly";

export const VELO_STARTING_MONTHLY_PRICE = Math.min(
  ...Object.values(VELO_PLAN_PRICES).map((plan) => plan.monthly),
);

export const formatPlanPriceBRL = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  }).format(value);
