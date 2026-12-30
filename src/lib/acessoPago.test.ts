import { beforeEach, describe, expect, it, vi } from "vitest";

const { readAccessPlan, invoke, rpc } = vi.hoisted(() => ({ readAccessPlan: vi.fn(), invoke: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke }, rpc } }));
vi.mock("@/lib/subscriptionAccess", () => ({ readAccessPlan }));

import { entraSemPagar, esperarLiberacao, rotaLivreSemPlano, temPlanoAtivo } from "./acessoPago";

const jaPassou = async () => undefined;

beforeEach(() => {
  readAccessPlan.mockReset();
  invoke.mockReset().mockResolvedValue({ data: null, error: null });
  rpc.mockReset().mockResolvedValue({ data: false, error: null });
});

describe("porta do painel", () => {
  it("só equipe e parceiros entram sem pagar", () => {
    for (const papel of ["admin", "moderator", "influencer"]) expect(entraSemPagar(papel, "a@b.com")).toBe(true);
    for (const papel of ["user", null, undefined, ""]) expect(entraSemPagar(papel, "a@b.com")).toBe(false);
  });

  it("sem plano, só a página de cancelar a renovação fica aberta", () => {
    expect(rotaLivreSemPlano("/dashboard/configuracoes/central-da-assinatura")).toBe(true);
    for (const rota of ["/dashboard", "/dashboard/catalogo", "/dashboard/configuracoes", "/dashboard/configuracoes/central-da-assinatura/x"]) {
      expect(rotaLivreSemPlano(rota)).toBe(false);
    }
  });

  it("gratis não é plano pago e falha de leitura não vira 'sem plano'", async () => {
    readAccessPlan.mockResolvedValueOnce("gratis");
    expect(await temPlanoAtivo("u")).toBe(false);
    readAccessPlan.mockResolvedValueOnce("base");
    expect(await temPlanoAtivo("u")).toBe(true);
    readAccessPlan.mockRejectedValueOnce(new Error("rede"));
    await expect(temPlanoAtivo("u")).rejects.toThrow("rede");
  });
});

describe("regra única do banco", () => {
  beforeEach(() => readAccessPlan.mockResolvedValue("gratis"));

  it("tolerância e período já pago continuam entrando", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await temPlanoAtivo("u")).toBe(true);
    expect(rpc).toHaveBeenCalledWith("tenho_acesso_ao_painel");
  });

  it("sem a função no banco, vale a regra do site", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "não existe" } });
    expect(await temPlanoAtivo("u")).toBe(false);
  });

  it("falha da consulta não vira 'sem plano'", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "tempo esgotado" } });
    await expect(temPlanoAtivo("u")).rejects.toThrow("tempo esgotado");
  });
});

describe("espera da liberação depois do pagamento", () => {
  it("libera quando o plano aparece, pedindo a conferência enquanto espera", async () => {
    readAccessPlan.mockResolvedValueOnce("gratis").mockRejectedValueOnce(new Error("rede")).mockResolvedValue("pro");
    expect(await esperarLiberacao("u", { esperar: jaPassou, corpo: { plan: "pro" } })).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke).toHaveBeenCalledWith("subscription-sync-self", { body: { plan: "pro" } });
  });

  it("não libera sem pagamento confirmado", async () => {
    readAccessPlan.mockResolvedValue("gratis");
    expect(await esperarLiberacao("u", { esperar: jaPassou, tentativas: 4 })).toBe(false);
  });

  it("quem já tinha plano espera a compra nova, mas não fica preso", async () => {
    readAccessPlan.mockResolvedValue("base");
    const sidPago = vi.fn().mockResolvedValue(false);
    expect(await esperarLiberacao("u", { esperar: jaPassou, sidPago })).toBe(true);
    expect(sidPago).toHaveBeenCalledTimes(5);
  });

  it("para quando a tela fecha", async () => {
    expect(await esperarLiberacao("u", { cancelado: () => true })).toBe(false);
    expect(readAccessPlan).not.toHaveBeenCalled();
  });
});
