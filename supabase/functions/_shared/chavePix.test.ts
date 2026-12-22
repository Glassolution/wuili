import { describe, expect, it } from "vitest";
import { chaveParaTela, cnpjValido, conferirChavePix, cpfValido, mascararChavePix, paraValidaPay, tipoDoPerfil } from "./chavePix";

describe("chave Pix", () => {
  it("valida os dígitos do CPF e do CNPJ", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-80")).toBe(false);
  });
  it("máscaras enquanto digita", () => {
    expect(mascararChavePix("cpf", "52998224725")).toBe("529.982.247-25");
    expect(mascararChavePix("cpf", "5299")).toBe("529.9");
    expect(mascararChavePix("cnpj", "11222333000181")).toBe("11.222.333/0001-81");
    expect(mascararChavePix("telefone", "5522997125948")).toBe("+55 (22) 99712-5948");
    expect(mascararChavePix("telefone", "552233334444")).toBe("+55 (22) 3333-4444");
    expect(mascararChavePix("telefone", "+55 (2")).toBe("+55 (2");
    expect(mascararChavePix("telefone", "")).toBe("+");
  });
  it("salva no formato da ValidaPay", () => {
    expect(conferirChavePix("telefone", "+55 (22) 99712-5948")).toEqual({ ok: true, valor: "+5522997125948", tipoValidaPay: "PHONE" });
    expect(conferirChavePix("telefone", "+55 (22) 89712-5948").ok).toBe(false);
    expect(conferirChavePix("cpf", "529.982.247-25")).toEqual({ ok: true, valor: "52998224725", tipoValidaPay: "CPF" });
    expect(conferirChavePix("email", " Loja@Exemplo.com ")).toEqual({ ok: true, valor: "loja@exemplo.com", tipoValidaPay: "EMAIL" });
    expect(conferirChavePix("aleatoria", "123E4567-E89B-12D3-A456-426614174000").ok).toBe(true);
    expect(conferirChavePix("aleatoria", "123").ok).toBe(false);
  });
  it("perfis antigos: máscara, CNPJ como 'cpf' e telefone sem +55", () => {
    expect(paraValidaPay("529.982.247-25", "cpf")).toEqual({ pixKey: "52998224725", pixKeyType: "CPF" });
    expect(paraValidaPay("11.222.333/0001-81", "cpf")).toEqual({ pixKey: "11222333000181", pixKeyType: "CNPJ" });
    expect(paraValidaPay("(22) 99712-5948", "telefone")).toEqual({ pixKey: "+5522997125948", pixKeyType: "PHONE" });
    expect(paraValidaPay("loja@exemplo.com", null)).toEqual({ pixKey: "loja@exemplo.com", pixKeyType: "EMAIL" });
    expect(paraValidaPay("12345", "cpf")).toBeNull();
    expect(tipoDoPerfil("cpf", "11222333000181")).toBe("cnpj");
    expect(chaveParaTela("telefone", "22997125948")).toBe("+55 (22) 99712-5948");
  });
});
