import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { gravidadeDoPasso, montarFluxo, recomendacaoDoPasso } from "./fluxoDoVender";

const t = (s: number) => new Date(Date.UTC(2026, 11, 3, 12, 0, s)).toISOString();
const etapa = (v: string, detail: string, s: number, device = "mobile") => ({ visitor_id: v, event: "vender_etapa", detail, device, created_at: t(s) });

describe("montarFluxo", () => {
  it("conta cada pessoa uma vez por tela, a perda entre telas e o cadastro do mesmo visitante", () => {
    const linhas = [
      etapa("a", "abertura", 0), etapa("a", "nao-precisa", 10), etapa("a", "planos", 40),
      { visitor_id: "a", event: "vender_plano", detail: "pro", device: "mobile", created_at: t(50) },
      { visitor_id: "a", event: "signup_success", detail: null, device: "mobile", created_at: t(90) },
      etapa("b", "abertura", 0), etapa("b", "abertura", 5), etapa("b", "nao-precisa", 20),
      etapa("c", "abertura", 0, "desktop"),
      etapa("teste-x", "abertura", 0),
    ];
    const f = montarFluxo(linhas, "");
    expect(f.abriram).toBe(3);
    // sem vídeo no ar, ele sai; as outras telas aparecem mesmo sem ninguém
    expect(f.passos.map((p) => p.etapa.id)).toEqual([
      "abertura", "nao-precisa", "caminhos", "conversa", "crescimento", "beneficios", "resgate", "recebe", "planos",
    ]);
    expect(f.passos.map((p) => p.chegaram)).toEqual([3, 2, 1, 1, 1, 1, 1, 1, 1]);
    expect(f.passos[0].sairam).toBe(1);
    expect(f.passos[0].tempoMediano).toBe(15);
    expect(f.passos[8].seguiram).toBe(1);
    expect(f.escolheramPlano).toBe(1);
    expect(f.criaramConta).toBe(1);
    expect(f.vsl).toBeNull();
    expect(montarFluxo(linhas, "desktop").abriram).toBe(1);
  });

  it("só aponta tela para sair quando há pessoas suficientes e ela não é obrigatória", () => {
    const base = { seguiram: 0, sairam: 0, tempoMediano: null };
    const conversa = { id: "conversa", nome: "Conversa", resumo: "", esforco: "", essencial: false };
    const pouca = { ...base, etapa: conversa, chegaram: 10, perda: 0.6 };
    const muita = { ...base, etapa: conversa, chegaram: 100, perda: 0.5 };
    expect(gravidadeDoPasso(pouca)).toBe("pouco");
    expect(gravidadeDoPasso(muita)).toBe("alta");
    expect(recomendacaoDoPasso(muita).titulo).toBe("Candidata a sair");
  });
});
