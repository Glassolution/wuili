import { beforeEach, describe, expect, it, vi } from "vitest";
import { comOrdemDoCatalogo, reiniciarOrdemDoCatalogo } from "@/lib/ordemDoCatalogo";

describe("comOrdemDoCatalogo", () => {
  beforeEach(reiniciarOrdemDoCatalogo);

  it("usa a nota real quando a coluna existe", async () => {
    const consultar = vi.fn(async (coluna: string) => ({ data: [coluna], error: null }));
    expect((await comOrdemDoCatalogo(consultar)).data).toEqual(["ranking_score"]);
    expect(consultar).toHaveBeenCalledTimes(1);
  });

  it("sem a coluna, cai na ordem antiga e não tenta de novo", async () => {
    const consultar = vi.fn(async (coluna: string) =>
      coluna === "ranking_score"
        ? { data: null, error: { code: "42703", message: "column catalog_products.ranking_score does not exist" } }
        : { data: [coluna], error: null },
    );
    expect((await comOrdemDoCatalogo(consultar)).data).toEqual(["orders_count"]);
    await comOrdemDoCatalogo(consultar);
    expect(consultar.mock.calls.map(([c]) => c)).toEqual(["ranking_score", "orders_count", "orders_count"]);
  });

  it("outro erro volta para a tela, sem esconder", async () => {
    const r = await comOrdemDoCatalogo(async () => ({ data: null, error: { code: "57014", message: "timeout" } }));
    expect(r.error?.code).toBe("57014");
  });
});
