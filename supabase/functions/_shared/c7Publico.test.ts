import { describe, expect, it } from "vitest";
import { decidirAcesso, grupoDoPlano, liberadoPara, modoDoPublico, normalizarPublico, publicoDoModo, textoDoPublico, type PublicoCompra } from "./c7Publico";

const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const pub = (grupos: string[], usuarios: string[] = []): PublicoCompra => normalizarPublico(grupos, usuarios);
const quem = (o: Partial<{ userId: string; admin: boolean; plano: string | null }>) => ({ userId: U2, admin: false, plano: null, ...o });

describe("público da compra pela API (0108)", () => {
  it("nenhum = desligada; os três planos = todos (até sem plano)", () => {
    expect(decidirAcesso(pub([]), quem({ admin: true, plano: "pro" }))).toBe(false);
    expect(decidirAcesso(pub(["base", "pro", "business"]), quem({ plano: "gratis" }))).toBe(true);
    expect(modoDoPublico(pub([]))).toBe("desligada");
    expect(modoDoPublico(pub(["base", "pro", "business"]))).toBe("todos");
    expect(modoDoPublico(pub(["admin", "pro"]))).toBe("admin");
  });
  it("admins, por plano e vendedores escolhidos; mais de um ao mesmo tempo", () => {
    const p = pub(["admin", "pro"], [U1]);
    expect(decidirAcesso(p, quem({ admin: true }))).toBe(true);
    expect(decidirAcesso(p, quem({ plano: "pro" }))).toBe(true);
    expect(decidirAcesso(p, quem({ plano: "plus" }))).toBe(true); // nome antigo do Pro
    expect(decidirAcesso(p, quem({ plano: "base" }))).toBe(false);
    expect(decidirAcesso(p, quem({ userId: U1, plano: "base" }))).toBe(true);
    expect(decidirAcesso(pub(["business"]), quem({ admin: true }))).toBe(false);
  });
  it("migração do valor antigo sem mudar o comportamento", () => {
    expect(publicoDoModo("admin")).toEqual({ grupos: ["admin"], usuarios: [] });
    expect(modoDoPublico(publicoDoModo("todos"))).toBe("todos");
    expect(modoDoPublico(publicoDoModo("desligada"))).toBe("desligada");
    expect(modoDoPublico(publicoDoModo("admin"))).toBe("admin");
  });
  it("normaliza: grupo desconhecido sai, uuid inválido sai, sem repetidos", () => {
    expect(normalizarPublico(["pro", "gratis", "admin"], [U1, "x", U1.toUpperCase()])).toEqual({ grupos: ["admin", "pro"], usuarios: [U1] });
    expect(grupoDoPlano("go")).toBe("base");
    expect(grupoDoPlano("gratis")).toBeNull();
  });
  it("texto do público", () => {
    expect(textoDoPublico(pub(["admin", "pro"], [U1, U2]))).toBe("Admins, Pro e 2 vendedores");
    expect(textoDoPublico(pub(["admin"]))).toBe("Admins");
    expect(textoDoPublico(pub([]))).toBe("Desligada");
    expect(textoDoPublico(pub(["admin", "base", "pro", "business"]))).toBe("Todos");
  });
});

describe("liberadoPara (consulta só o necessário)", () => {
  const supa = (o: { admin?: boolean; plano?: string }) => {
    const chamadas: string[] = [];
    return {
      chamadas,
      rpc: async (nome: string) => { chamadas.push(nome); return { data: o.admin === true }; },
      from: (t: string) => {
        chamadas.push(t);
        return { select: () => ({ eq: async () => ({ data: o.plano ? [{ plan: o.plano, status: "active", provider: "legacy" }] : [], error: null }) }) };
      },
    };
  };
  it("lista de vendedores não consulta nada", async () => {
    const s = supa({});
    expect(await liberadoPara(s, U1, pub(["pro"], [U1]))).toBe(true);
    expect(s.chamadas).toEqual([]);
  });
  it("admin: só is_admin; plano: lê a assinatura", async () => {
    const s = supa({ admin: true });
    expect(await liberadoPara(s, U2, pub(["admin"]))).toBe(true);
    expect(s.chamadas).toEqual(["is_admin"]);
    const s2 = supa({ plano: "business" });
    expect(await liberadoPara(s2, U2, pub(["business"]))).toBe(true);
    expect(s2.chamadas).toEqual(["subscriptions"]);
    expect(await liberadoPara(supa({ plano: "base" }), U2, pub(["business"]))).toBe(false);
  });
  it("admin já conhecido não chama is_admin; sem usuário = não", async () => {
    const s = supa({});
    expect(await liberadoPara(s, U2, pub(["admin"]), true)).toBe(true);
    expect(s.chamadas).toEqual([]);
    expect(await liberadoPara(s, null, pub(["admin", "base", "pro", "business"]))).toBe(false);
  });
});
