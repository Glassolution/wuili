import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { encerrarEtiquetaDaVenda } from "./cancelamentoEtiqueta";

const banco = (error: { message: string } | null) => {
  const chamadas: unknown[][] = [];
  const q = {
    update: (v: unknown) => { chamadas.push(["update", v]); return q; },
    eq: (...a: unknown[]) => { chamadas.push(["eq", ...a]); return q; },
    in: (...a: unknown[]) => { chamadas.push(["in", ...a]); return Promise.resolve({ error }); },
  };
  return { chamadas, from: () => q };
};

describe("venda cancelada no Mercado Livre", () => {
  it("encerra só o registro ainda aberto e só com colunas que existem", async () => {
    const b = banco(null);
    expect(await encerrarEtiquetaDaVenda(b, "123", "t")).toBe(true);
    expect(Object.keys(b.chamadas[0][1] as object).sort()).toEqual(["status", "updated_at"]);
    expect(b.chamadas[1]).toEqual(["eq", "ml_order_id", "123"]);
  });
  it("erro do banco não derruba a entrada de pedidos", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await encerrarEtiquetaDaVenda(banco({ message: "x" }), "123", "t")).toBe(false);
    log.mockRestore();
  });
  it("nenhuma rotina volta a usar a coluna que não existe", () => {
    for (const f of ["_shared/mlWebhookQueue.ts", "ml-sync-orders/index.ts", "check-pending-refunds/index.ts"]) {
      expect(readFileSync(`supabase/functions/${f}`, "utf8")).not.toMatch(/refund_required/);
    }
  });
});
