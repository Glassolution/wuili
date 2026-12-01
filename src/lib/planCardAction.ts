export type PaidPlanId = "base" | "pro" | "business";
export type VisiblePlanId = "gratis" | PaidPlanId;

const PLAN_RANK: Record<VisiblePlanId, number> = {
  gratis: 0,
  base: 1,
  pro: 2,
  business: 3,
};

const PLAN_LABEL: Record<PaidPlanId, string> = {
  base: "Base",
  pro: "Pro",
  business: "Business",
};

export function getPlanCardAction(
  currentPlan: VisiblePlanId,
  targetPlan: PaidPlanId,
  options: { loading?: boolean; sandbox?: boolean; unavailable?: boolean } = {},
) {
  if (options.sandbox) return { label: "Testar no Sandbox", disabled: false, kind: "sandbox" as const };
  if (options.loading) return { label: "Carregando plano…", disabled: true, kind: "loading" as const };
  if (currentPlan === targetPlan) return { label: "Plano atual", disabled: true, kind: "current" as const };
  if (PLAN_RANK[targetPlan] < PLAN_RANK[currentPlan]) return { label: "Plano inferior", disabled: true, kind: "lower" as const };
  if (options.unavailable) return { label: "Anual indisponível", disabled: true, kind: "unavailable" as const };
  if (currentPlan === "gratis") return { label: `Assinar ${PLAN_LABEL[targetPlan]}`, disabled: false, kind: "subscribe" as const };
  return { label: "Fazer upgrade", disabled: false, kind: "upgrade" as const };
}
