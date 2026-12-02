import { describe, it, expect } from "vitest";
import { canPublishProducts } from "./planLimits";

describe("publicação grátis", () => {
  it("conta sem plano pode publicar 1 produto", () => {
    expect(canPublishProducts("gratis", { totalPublications: 0, publishedProducts: 0 })).toBe(true);
  });
  it("depois da primeira, mesmo encerrada, não pode mais", () => {
    expect(canPublishProducts("gratis", { totalPublications: 1, publishedProducts: 0 })).toBe(false);
  });
  it("planos pagos seguem o limite de ativos", () => {
    expect(canPublishProducts("base", { totalPublications: 10, publishedProducts: 10 })).toBe(true);
  });
});
