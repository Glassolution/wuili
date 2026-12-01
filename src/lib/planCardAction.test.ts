import { describe, expect, it } from "vitest";
import { getPlanCardAction, type PaidPlanId, type VisiblePlanId } from "./planCardAction";

describe("ações dos cards de plano", () => {
  const plans: PaidPlanId[] = ["base", "pro", "business"];
  const cases: Array<{ current: VisiblePlanId; expected: string[] }> = [
    { current: "gratis", expected: ["Assinar Base", "Assinar Pro", "Assinar Business"] },
    { current: "base", expected: ["Plano atual", "Fazer upgrade", "Fazer upgrade"] },
    { current: "pro", expected: ["Plano inferior", "Plano atual", "Fazer upgrade"] },
    { current: "business", expected: ["Plano inferior", "Plano inferior", "Plano atual"] },
  ];

  it.each(cases)("mostra ações corretas para $current sem iniciar checkout", ({ current, expected }) => {
    const actions = plans.map((target) => getPlanCardAction(current, target));
    expect(actions.map((action) => action.label)).toEqual(expected);
    expect(actions.some((action) => action.kind === "lower" && !action.disabled)).toBe(false);
  });

  it.each(["gratis", "base", "pro", "business"] as VisiblePlanId[])("não abre checkout anual para $current", (current) => {
    for (const target of plans) {
      const action = getPlanCardAction(current, target, { unavailable: true });
      expect(action.disabled || action.kind === "current" || action.kind === "lower").toBe(true);
      if (action.kind === "unavailable") expect(action.label).toBe("Anual indisponível");
    }
  });
});
