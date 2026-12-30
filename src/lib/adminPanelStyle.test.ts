import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ linhas: new Map<string, string>(), falhar: false }));
vi.mock("@/integrations/supabase/client", () => ({
  isSupabaseEnabled: true,
  supabase: {
    from: () => ({
      select: () => ({
        eq: (_c: string, id: string) => ({
          maybeSingle: async () => banco.falhar
            ? { data: null, error: new Error("fora do ar") }
            : { data: banco.linhas.has(id) ? { painel_estilo: banco.linhas.get(id) } : null, error: null },
        }),
      }),
      upsert: async (l: { user_id: string; painel_estilo: string }) => {
        if (banco.falhar) return { error: new Error("fora do ar") };
        banco.linhas.set(l.user_id, l.painel_estilo);
        return { error: null };
      },
    }),
  },
}));

/** Módulo novo = outra aba, outro login ou outro aparelho. */
const abrir = async () => {
  vi.resetModules();
  return import("./adminPanelStyle");
};

describe("estilo do painel admin na conta", () => {
  beforeEach(() => {
    banco.linhas.clear();
    banco.falhar = false;
    localStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sem escolha, o padrão é o atual", async () => {
    const m = await abrir();
    expect(await m.loadAdminPanelStyle("a")).toBe("current");
    expect(banco.linhas.size).toBe(0);
  });

  it("a escolha vale em outro aparelho, sem nada no navegador", async () => {
    await (await abrir()).saveAdminPanelStyle("a", "old");
    localStorage.clear();
    expect(await (await abrir()).loadAdminPanelStyle("a")).toBe("old");
  });

  it("cada admin tem a sua, no mesmo navegador", async () => {
    await (await abrir()).saveAdminPanelStyle("a", "old");
    const m = await abrir();
    expect(await m.loadAdminPanelStyle("b")).toBe("current");
    expect(await m.loadAdminPanelStyle("a")).toBe("old");
  });

  it("banco fora do ar não volta para o padrão", async () => {
    await (await abrir()).saveAdminPanelStyle("a", "old");
    banco.falhar = true;
    expect(await (await abrir()).loadAdminPanelStyle("a")).toBe("old");
  });

  it("se não gravar, avisa e a tela não muda", async () => {
    const m = await abrir();
    await m.loadAdminPanelStyle("a");
    banco.falhar = true;
    await expect(m.saveAdminPanelStyle("a", "old")).rejects.toThrow();
    expect(m.getAdminPanelStyle()).toBe("current");
  });

  it("leva para a conta a escolha antiga do navegador, uma vez só", async () => {
    localStorage.setItem("velo:admin-panel-style", "old");
    expect(await (await abrir()).loadAdminPanelStyle("a")).toBe("old");
    expect(banco.linhas.get("a")).toBe("old");
    expect(await (await abrir()).loadAdminPanelStyle("b")).toBe("current");
  });

  it("a escolha da conta ganha da cópia velha do navegador", async () => {
    banco.linhas.set("a", "current");
    localStorage.setItem("velo:admin-panel-style:a", "old");
    expect(await (await abrir()).loadAdminPanelStyle("a")).toBe("current");
  });
});
