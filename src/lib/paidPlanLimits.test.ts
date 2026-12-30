import { describe, expect, it } from "vitest";
import { PLAN_LIMITS, hasReachedLimit, remainingLimit } from "./planLimits";
import { PLAN_LIMITS as SERVER } from "../../supabase/functions/_shared/plan-limits";

describe("sem plano não há uso de IA", () => {
  it.each(["aiImagesPerMonth", "aiCharacters", "atlasMessagesPerDay"] as const)("%s é zero nos dois lados e bloqueia desde o primeiro uso", key => {
    expect(PLAN_LIMITS.gratis[key]).toBe(0);
    expect(SERVER.gratis[key]).toBe(0);
    expect(hasReachedLimit(0, PLAN_LIMITS.gratis[key])).toBe(true);
    expect(remainingLimit(0, PLAN_LIMITS.gratis[key])).toBe(0);
  });
});