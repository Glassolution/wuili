import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {}, withFreshSupabaseSession: vi.fn() }));
import { exemploDeProdutos, extrairNicho, novoBriefing, EXEMPLOS_DO_DIFERENCIAL, FRASE_CORES_POR_MIM, CORES_ESCOLHIDAS_POR_MIM } from "./briefingDaLoja";

describe("nicho da loja", () => {
  it("tira vender/meu/minha do começo", () => {
    expect(extrairNicho("Quero criar uma loja para vender meu e-book de receitas fit")).toBe("e-book de receitas fit");
    expect(extrairNicho("Quero criar um site para minha barbearia")).toBe("barbearia");
    expect(extrairNicho("Quero uma loja pra vender diamantes de Free Fire")).toBe("diamantes de Free Fire");
    expect(extrairNicho("Quero criar uma loja de roupas femininas")).toBe("roupas femininas");
  });
  it("exemplo de produtos segue o nicho", () => {
    const ex = (f: string) => exemploDeProdutos(novoBriefing(f));
    expect(ex("Quero criar uma loja de roupas femininas")).not.toMatch(/potes/);
    expect(ex("Quero criar um site para minha barbearia")).not.toMatch(/Clareamento/);
    expect(ex("Quero criar uma loja para vender meu e-book de receitas fit")).toMatch(/receitas fit/);
    expect(ex("Quero uma loja pra vender diamantes de Free Fire")).toMatch(/diamantes/);
    expect(ex("Quero uma loja de luminárias")).not.toMatch(/potes/);
  });
  it("diferencial e cores", () => {
    expect(EXEMPLOS_DO_DIFERENCIAL.servico).toMatch(/hora marcada/);
    expect(EXEMPLOS_DO_DIFERENCIAL.infoproduto).not.toMatch(/tecido/);
    expect(CORES_ESCOLHIDAS_POR_MIM).toBe("Preto e dourado");
    expect(FRASE_CORES_POR_MIM).toBe("Escolhi preto e dourado pra você: combina com uma marca ousada.");
  });
});
