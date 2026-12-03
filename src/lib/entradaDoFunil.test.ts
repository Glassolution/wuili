import { afterEach, describe, expect, it } from "vitest";
import { abrirFunilParaQuemVemDoMeta, FUNIL_VENDER_ATIVO, veioDoMeta } from "./entradaDoFunil";

const CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const INSTAGRAM = `${CHROME} Instagram 300.0.0.0`;
const FACEBOOK = `${CHROME} [FBAN/FBIOS;FBAV/440.0.0]`;

describe("funil suspenso até reativação do dono", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("mantém a página de vendas desligada", () => {
    expect(FUNIL_VENDER_ATIVO).toBe(false);
  });

  it("Meta Ads permanece na landing com os identificadores preservados", () => {
    window.history.replaceState(null, "", "/?fbclid=abc&utm_source=facebook&utm_campaign=campanha");
    abrirFunilParaQuemVemDoMeta();
    expect(window.location.pathname + window.location.search).toBe("/?fbclid=abc&utm_source=facebook&utm_campaign=campanha");
  });

  it("bio do Instagram permanece na landing padrão", () => {
    window.history.replaceState(null, "", "/?utm_source=instagram&utm_medium=bio");
    abrirFunilParaQuemVemDoMeta();
    expect(window.location.pathname + window.location.search).toBe("/?utm_source=instagram&utm_medium=bio");
  });

  it.each(["/vender", "/vender/"])("link direto %s vai para a landing sem perder origem nem âncora", (path) => {
    window.history.replaceState(null, "", `${path}?utm_source=ig&utm_medium=bio&fbclid=abc#como-funciona`);
    abrirFunilParaQuemVemDoMeta();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/?utm_source=ig&utm_medium=bio&fbclid=abc#como-funciona");
  });

  it("não muda outras páginas", () => {
    window.history.replaceState(null, "", "/cadastro?utm_source=facebook");
    abrirFunilParaQuemVemDoMeta();
    expect(window.location.pathname + window.location.search).toBe("/cadastro?utm_source=facebook");
  });
});

describe("veioDoMeta", () => {
  it("anúncio do Meta (fbclid) vai para o funil", () => {
    expect(veioDoMeta("?fbclid=abc&utm_source=facebook", "", CHROME)).toBe(true);
    expect(veioDoMeta("?fbclid=abc", "", CHROME)).toBe(true);
  });

  it("UTM do Facebook ou Instagram vai para o funil", () => {
    expect(veioDoMeta("?utm_source=instagram&utm_medium=bio", "", CHROME)).toBe(true);
    expect(veioDoMeta("?utm_source=ig", "", CHROME)).toBe(true);
  });

  it("vindo do site ou do app do Facebook/Instagram vai para o funil", () => {
    expect(veioDoMeta("", "https://l.instagram.com/", CHROME)).toBe(true);
    expect(veioDoMeta("", "https://lm.facebook.com/", CHROME)).toBe(true);
    expect(veioDoMeta("", "", INSTAGRAM)).toBe(true);
    expect(veioDoMeta("", "", FACEBOOK)).toBe(true);
  });

  it("Google, TikTok, outro link ou endereço digitado ficam na landing", () => {
    expect(veioDoMeta("?gclid=xyz", "https://www.google.com/", CHROME)).toBe(false);
    expect(veioDoMeta("", "https://www.google.com/", CHROME)).toBe(false);
    expect(veioDoMeta("?utm_source=google", "", CHROME)).toBe(false);
    expect(veioDoMeta("?ttclid=1&utm_source=tiktok", "", CHROME)).toBe(false);
    expect(veioDoMeta("?utm_source=whatsapp", "", CHROME)).toBe(false);
    expect(veioDoMeta("", "https://exemplo.com.br/", CHROME)).toBe(false);
    expect(veioDoMeta("", "", CHROME)).toBe(false);
  });

  it("origem explícita de outra plataforma ganha do navegador do Instagram", () => {
    expect(veioDoMeta("?utm_source=tiktok", "", INSTAGRAM)).toBe(false);
  });
});
