import { describe, expect, it } from "vitest";
import { MAX_TITULO, marcasInventadas, organizarMarcaNoTitulo as org, podeSerMarcaDoProduto } from "./tituloMarca";

const AGOLD = "Carregador Turbo Agold 40w Ca40-6 Tipo C Para iPhone";

describe("organizarMarcaNoTitulo", () => {
  it("caso real: iPhone sai do começo e a marca Agold fica", () => {
    expect(org("Carregador iPhone Turbo 40w Agold Ca40-6 Usb Tipo C", AGOLD)).toBe("Carregador Turbo 40w Agold Ca40-6 Usb Tipo C Para iPhone");
    expect(org("iPhone Carregador Turbo Agold 40w", AGOLD)).toBe("Carregador Turbo Agold 40w Compatível iPhone");
    expect(org("Carregador Para iPhone Tipo C 40w Agold", AGOLD)).toBe("Carregador Tipo C 40w Agold Compatível iPhone");
  });

  it("marca real do produto fica onde está", () => {
    for (const t of [
      "Caixa De Som Jbl Go 4 Bluetooth 4.2 W Rms", "JBL Fone De Ouvido In-ear Sem Fio Wave Beam Preto",
      "Câmera Xiaomi C201 Visão Noturna", "Xiaomi Mi Tv Stick Português Controle Voz Full Hd 8gb",
      "Relogio Smartwatch Xiaomi Redmi Watch 5 Lite Gps", "Rastreador Xiaomi Tag Localizador Google E Apple Find",
      "Gloss Labial Liphoney Fran By Franciny Ehlke 5g", "Fone Bluetooth TWS-9 com Case",
    ]) expect(org(t)).toBe(t);
  });

  it("fabricante só como compatibilidade vai para o fim, com o modelo junto", () => {
    expect(org("Samsung Galaxy Tab S9 Capa Teclado", "Capa Teclado Para Samsung Galaxy Tab S9")).toBe("Capa Teclado Compatível Samsung Galaxy Tab S9");
    expect(org("Capa Para Xiaomi Redmi Pad 2")).toBe("Capa Compatível Xiaomi Redmi Pad 2");
    expect(org("iPhone 13 Pro Max Capa Silicone Preta")).toBe("Capa Silicone Preta Compatível iPhone 13 Pro Max");
  });

  it("lista de aparelhos anda inteira", () => {
    expect(org("Controle Fliperama Arcade Dobe Para Ps4, Xbox, Pc E Outros")).toMatch(/^Controle Fliperama Arcade Dobe (Compatível|Para) Ps4, Xbox, Pc E Outros$/);
  });

  it("nunca passa de 60 nem perde número ou marca real ao abrir espaço", () => {
    const t = org("Suporte Ventosa Starlink Mini Veicular Carro Vidro Case Teto");
    expect(t.length).toBeLessThanOrEqual(MAX_TITULO);
    expect(t).toMatch(/^Suporte Ventosa Veicular.* Compatível Starlink Mini$/);
  });

  it("repetir não muda mais nada e texto estranho volta igual", () => {
    const uma = org("Carregador iPhone Turbo 40w Agold", AGOLD);
    expect(org(uma, AGOLD)).toBe(uma);
    for (const t of ["", "iPhone", "Para iPhone"]) expect(org(t)).toBe(t);
  });
});

describe("podeSerMarcaDoProduto", () => {
  it("compatibilidade não vira marca da ficha; marca real e as demais passam", () => {
    expect(podeSerMarcaDoProduto("Apple", AGOLD)).toBe(false);
    expect(podeSerMarcaDoProduto("Samsung", "Controle Remoto Compativel Smart Tv Samsung 4k")).toBe(false);
    expect(podeSerMarcaDoProduto("Xiaomi", "Capa Para Xiaomi Redmi Pad 2")).toBe(false);
    expect(podeSerMarcaDoProduto("Xiaomi", "Câmera Xiaomi C201 Visão Noturna")).toBe(true);
    expect(podeSerMarcaDoProduto("JBL", "Caixa De Som Para Festa Jbl Go 4")).toBe(true);
    expect(podeSerMarcaDoProduto("Philips", "Carregador")).toBe(true);
  });
});

describe("marcasInventadas", () => {
  it("aponta marca que a IA trouxe de fora", () => {
    expect(marcasInventadas("Cabo Usb-c Samsung 60w", "Cabo Usb-c 60w")).toEqual(["samsung"]);
    expect(marcasInventadas("Carregador Agold iPhone", AGOLD)).toEqual([]);
  });
});
