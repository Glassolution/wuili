import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteOwnedProjects } from "./userProjects";

const { from, byOwner, byIds, select } = vi.hoisted(() => {
  const select = vi.fn();
  const byIds = vi.fn(() => ({ select }));
  const byOwner = vi.fn(() => ({ in: byIds }));
  const from = vi.fn(() => ({ delete: () => ({ eq: byOwner }) }));
  return { from, byOwner, byIds, select };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from },
  withFreshSupabaseSession: (request: () => PromiseLike<unknown>) => request(),
}));

describe("deleteOwnedProjects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    select.mockReset();
  });

  it("restringe a exclusão ao dono e só devolve os IDs confirmados pelo banco", async () => {
    select.mockResolvedValueOnce({ data: [{ id: "proprio" }], error: null });

    await expect(deleteOwnedProjects("dono", ["proprio", "compartilhado"])).resolves.toEqual(["proprio"]);

    expect(from).toHaveBeenCalledWith("user_projects");
    expect(byOwner).toHaveBeenCalledWith("user_id", "dono");
    expect(byIds).toHaveBeenCalledWith("id", ["proprio", "compartilhado"]);
    expect(select).toHaveBeenCalledWith("id");
  });

  it("preserva as exclusões confirmadas se o lote seguinte falhar", async () => {
    const ids = Array.from({ length: 205 }, (_, i) => String(i));
    const primeiroLote = ids.slice(0, 100);
    select
      .mockResolvedValueOnce({ data: primeiroLote.map((id) => ({ id })), error: null })
      .mockRejectedValueOnce(new Error("Conexão interrompida"));

    await expect(deleteOwnedProjects("dono", ids)).resolves.toEqual(primeiroLote);

    expect(byIds).toHaveBeenCalledTimes(2);
    expect(byIds).toHaveBeenNthCalledWith(2, "id", ids.slice(100, 200));
  });
});
