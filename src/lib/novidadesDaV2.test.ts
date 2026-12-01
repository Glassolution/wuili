import { beforeEach, describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { deveMostrarNovidades, marcarNovidadesVistasNoAparelho } from "./novidadesDaV2";

const conta = (criadaEm: string, metadata: Record<string, unknown> = {}, id = "u1") =>
  ({ id, created_at: criadaEm, user_metadata: metadata }) as unknown as User;

describe("deveMostrarNovidades", () => {
  beforeEach(() => window.localStorage.clear());

  it("mostra para quem tinha conta antes da v2", () => {
    expect(deveMostrarNovidades(conta("2026-10-15T12:00:00Z"))).toBe(true);
  });

  it("não mostra para conta criada depois da v2", () => {
    expect(deveMostrarNovidades(conta("2026-12-05T12:00:00Z"))).toBe(false);
  });

  it("não mostra de novo depois de vista na conta ou no aparelho", () => {
    expect(deveMostrarNovidades(conta("2026-10-15T12:00:00Z", { novidades_vistas: "v2" }))).toBe(false);
    marcarNovidadesVistasNoAparelho("u2");
    expect(deveMostrarNovidades(conta("2026-10-15T12:00:00Z", {}, "u2"))).toBe(false);
  });

  it("não mostra sem usuário", () => {
    expect(deveMostrarNovidades(null)).toBe(false);
  });
});
