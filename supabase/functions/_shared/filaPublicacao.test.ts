import { describe, expect, it } from "vitest";
import { destinoNaFila } from "./filaPublicacao";
import { voltagemDaLista, voltagensDaVariacao } from "./mlVoltagem";
import { mensagemContaBloqueada } from "./mensagensVendedorML";
import { anuncioSemMercadoEnvios } from "./mercadoEnvios";

describe("fila automática", () => {
  it("não repete o que não muda sozinho", () => {
    expect(destinoNaFila(400, "INVALID_PRICE")).toEqual({ acao: "parar", status: "needs_fix" });
    expect(destinoNaFila(400)).toEqual({ acao: "parar", status: "needs_fix" });
    expect(destinoNaFila(409, "INSUFFICIENT_COMPLIANT_IMAGES")).toEqual({ acao: "parar", status: "needs_photo" });
    // 502, mas repetir poderia cobrar outra foto.
    expect(destinoNaFila(502, "IMAGE_GENERATION_UNCERTAIN").acao).toBe("parar");
    expect(destinoNaFila(409, "DUPLICATE_PUBLICATION").acao).toBe("encerrar");
  });
  it("conta e plano são tentados uma vez por dia", () => {
    for (const code of ["ML_SELLER_CANNOT_LIST", "ML_NOT_CONNECTED"]) expect(destinoNaFila(400, code)).toEqual({ acao: "esperar", horas: 24 });
    expect(destinoNaFila(403).acao).toBe("esperar");
    expect(destinoNaFila(401).acao).toBe("esperar");
  });
  it("instabilidade continua sendo repetida", () => {
    for (const [s, c] of [[503, "IMAGE_COMPLIANCE_UNAVAILABLE"], [500, undefined], [429, undefined], [0, undefined]] as const) {
      expect(destinoNaFila(s, c).acao).toBe("repetir");
    }
  });
});

describe("voltagem", () => {
  const lista = [{ id: "198813", name: "220V" }, { id: "39205162", name: "127V" }, { id: "39205163", name: "127/220V" }, { id: "909022", name: "12V" }];
  it.each([
    ["110v", "127V"], ["127 V", "127V"], ["220V 60Hz", "220V"], ["Bivolt", "127/220V"], ["110/220v", "127/220V"], ["220-110", "127/220V"], ["100-240V", "127/220V"], ["12v", "12V"],
  ])("%s vira %s", (de, para) => expect(voltagemDaLista(de, lista)).toMatchObject({ value_name: para, value_id: expect.any(String) }));
  it("sem par na lista usa o formato com V", () => expect(voltagemDaLista("3.7v", lista)).toEqual({ value_name: "3.7V" }));
  it("texto sem tensão fica como está", () => {
    expect(voltagemDaLista("Preto", lista)).toBeNull();
    expect(voltagensDaVariacao(["Preto", "110v"], lista).map((v) => v.value_name)).toEqual(["Preto", "127V"]);
  });
  it("duas opções nunca viram o mesmo valor", () =>
    expect(voltagensDaVariacao(["110V", "127V"], lista).map((v) => v.value_name)).toEqual(["110V", "127V"]));
});

describe("mensagens da conta", () => {
  const junto = ["User is unable to list.", "seller.unable_to_list"];
  it("diz o que falta, sem código do ML", () => {
    const m = mensagemContaBloqueada(["address_pending", "rejected_by_regulations", ...junto]);
    expect(m).toMatch(/endereço/);
    expect(m).toMatch(/documentos/);
    expect(m).not.toMatch(/_|unable/);
    expect(mensagemContaBloqueada(["restrictions_coliving", ...junto])).toMatch(/outra conta/);
    expect(mensagemContaBloqueada(junto)).toMatch(/não informou o motivo/);
  });
  it("postar nos Correios é Mercado Envios; a combinar não é", () => {
    expect(anuncioSemMercadoEnvios({ mode: "me2", logistic_type: "drop_off" })).toBe(false);
    expect(anuncioSemMercadoEnvios({ mode: "not_specified", logistic_type: "not_specified" })).toBe(true);
    expect(anuncioSemMercadoEnvios({ logistic_type: "drop_off" })).toBe(false);
    expect(anuncioSemMercadoEnvios({})).toBe(false);
  });
});
