import { describe, expect, it, vi } from "vitest";
import { caminhosDaVelo } from "@/lib/lousa/fluxo";
import { CHEGOU, contarFluxo, type DadosDoFluxo } from "@/lib/lousa/numerosDoFluxo";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const TELAS = ["landing", "email", "conta", "planos", "pagamento"];
const hora = (h: number) => new Date(Date.UTC(2026, 11, 30, h)).toISOString();
const visita = (visitor_id: string, extra: Partial<DadosDoFluxo["visitas"][number]> = {}) =>
  ({ visitor_id, device: "mobile", created_at: hora(10), tipo: "real" as const, ...extra });
const evento = (visitor_id: string, event: string, h = 11) => ({ visitor_id, event, created_at: hora(h) });
const conta = (id: string, h = 12) => ({ user_id: `u-${id}`, visitor_id: id, created_at: hora(h) });
const montar = (dados: Partial<DadosDoFluxo>): DadosDoFluxo => ({
  visitas: [],
  cadastros: [],
  contas: [],
  contasNosPlanos: [],
  assinaturas: [],
  ...dados,
});

describe("números do fluxo", () => {
  it.each(["celular", "computador"] as const)("mede toda tela até o pagamento (%s)", (aparelho) => {
    const ids = caminhosDaVelo({ aparelho, produtoId: "p" })[0].telas.map((tela) => tela.id);
    for (const id of ids.slice(0, ids.indexOf("pagamento") + 1)) expect(CHEGOU[id], id).toBeTypeOf("function");
  });

  it("acompanha as mesmas pessoas e marca onde mais saem", () => {
    const dados = montar({
      visitas: ["so-viu-1", "so-viu-2", "so-viu-3", "email", "digitou", "planos", "pagamento", "pagou"].map((id) => visita(id)),
      cadastros: ["email", "digitou", "planos", "pagamento", "pagou"]
        .map((id) => evento(id, "signup_view"))
        .concat(evento("digitou", "signup_start")),
      contas: [conta("planos"), conta("pagamento"), conta("pagou")],
      contasNosPlanos: ["u-planos", "u-pagamento", "u-pagou"],
      assinaturas: [
        { user_id: "u-pagamento", status: "pending" },
        { user_id: "u-pagou", status: "pending" },
        { user_id: "u-pagou", status: "active" },
      ],
    });
    expect(contarFluxo(dados, TELAS, "celular")).toEqual({
      landing: { chegaram: 8, passaram: 5, sairam: 3, maiorSaida: true },
      email: { chegaram: 5, passaram: 4, sairam: 1, maiorSaida: false },
      conta: { chegaram: 4, passaram: 3, sairam: 1, maiorSaida: false },
      planos: { chegaram: 3, passaram: 2, sairam: 1, maiorSaida: false },
      pagamento: { chegaram: 2, passaram: 1, sairam: 1, maiorSaida: false },
    });
  });

  it("não conta robô, teste da equipe, outro aparelho nem visita repetida", () => {
    const dados = montar({
      visitas: [
        visita("a"),
        visita("a", { created_at: hora(9) }),
        visita("robo", { tipo: "automatico" }),
        visita("equipe", { tipo: "interno" }),
        visita("pc", { device: "desktop" }),
      ],
    });
    expect(contarFluxo(dados, TELAS, "celular").landing.chegaram).toBe(1);
    expect(contarFluxo(dados, TELAS, "computador").landing.chegaram).toBe(1);
  });

  it("deixa de fora quem já era cliente", () => {
    const dados = montar({
      visitas: ["novo", "entrou", "conta-antes", "antigo"].map((id) => visita(id)),
      cadastros: [evento("entrou", "signup_view"), evento("entrou", "login_success")],
      contas: [conta("conta-antes", 8)],
    });
    expect(contarFluxo(dados, TELAS, "celular", ["antigo"]).landing.chegaram).toBe(1);
  });

  it("quem cria a conta com Google passa pelas telas do meio", () => {
    const dados = montar({
      visitas: [visita("g")],
      cadastros: [evento("g", "signup_view")],
      contas: [conta("g")],
      contasNosPlanos: ["u-g"],
    });
    const numeros = contarFluxo(dados, TELAS, "celular");
    expect(numeros.conta).toMatchObject({ chegaram: 1, sairam: 0 });
    expect(numeros.planos).toMatchObject({ chegaram: 1, sairam: 1, maiorSaida: true });
  });

  it("sem ninguém no período, não aponta tela nenhuma", () => {
    const numeros = Object.values(contarFluxo(montar({}), TELAS, "celular"));
    expect(numeros.every((n) => n.chegaram === 0 && !n.maiorSaida)).toBe(true);
  });
});
