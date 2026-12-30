// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://www.velods.com.br/"}
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initMetaPixel, trackPixel } from "./metaPixel";
import {
  hostDeTeste,
  medirMetaVelo,
  metaVeloCadastroConcluido,
  metaVeloCliqueCadastro,
  metaVeloCompraConcluida,
  metaVeloInicioCheckout,
  rotaTemPixelMeta,
  VELO_META_PIXEL_ID,
  VELO_META_PIXEL_ID_BM2,
} from "./veloMetaPixel";

const w = window as unknown as Record<string, unknown>;
const pago = async () => true;
const queue = () => (w.fbq as { queue: unknown[][] }).queue;
const eventosVelo = () =>
  queue().filter((a) => String(a[0]).startsWith("trackSingle") && a[1] === VELO_META_PIXEL_ID).map((a) => a[2]);

beforeEach(() => {
  for (const key of ["fbq", "_fbq", "__veloMetaPixels", "__veloSellerMetaPixels"]) delete w[key];
  document.head.innerHTML = "";
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
  Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: false });
});

describe("pixel dos anúncios da Velo", () => {
  it("não mede no computador de quem desenvolve nem nas prévias; mede no site", () => {
    for (const host of ["localhost", "127.0.0.1", "192.168.0.12", "lovable.dev", "id-preview-1--abc.lovable.app", "velo-git-main.vercel.app"]) {
      expect(hostDeTeste(host)).toBe(true);
    }
    for (const host of ["www.velods.com.br", "velods.com.br", "outrolovable.app", "10anos.com.br"]) {
      expect(hostDeTeste(host)).toBe(false);
    }
  });

  it("usa o ID 1471185231740534", () => {
    expect(VELO_META_PIXEL_ID).toBe("1471185231740534");
  });

  it("mede visitas e cadastro somente no pixel da Velo, mesmo com um seller inicializado", () => {
    const seller = "1234567890123456";
    initMetaPixel(seller);
    medirMetaVelo("PageView");
    medirMetaVelo("CompleteRegistration", { status: true });
    trackPixel("Purchase", { currency: "BRL", value: 10 });
    expect(queue()).toContainEqual(["trackSingle", VELO_META_PIXEL_ID, "CompleteRegistration", { status: true }]);
    expect(queue()).toContainEqual(["trackSingle", seller, "Purchase", { currency: "BRL", value: 10 }]);
    expect(queue().filter((args) => args[0] === "track")).toHaveLength(0);
    expect(queue().filter((args) => args[1] === VELO_META_PIXEL_ID && args[2] === "Purchase")).toHaveLength(0);
    expect(document.querySelectorAll("#meta-pixel-base")).toHaveLength(1);
  });

  it("roda na landing, cadastro e checkout de assinatura; não nas lojas nem no painel", () => {
    for (const path of ["/", "/login", "/cadastro", "/checkout", "/assinatura/confirmada"]) {
      expect(rotaTemPixelMeta(path)).toBe(true);
    }
    for (const path of ["/loja/teste", "/store/teste", "/dashboard", "/preview/teste"]) {
      expect(rotaTemPixelMeta(path)).toBe(false);
      window.history.replaceState({}, "", path);
      medirMetaVelo("PageView");
    }
    expect(w.fbq).toBeUndefined();
  });

  it("respeita a recusa do navegador (Global Privacy Control), até nos eventos forçados", () => {
    window.history.replaceState({}, "", "/cadastro");
    Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: true });
    medirMetaVelo("PageView");
    metaVeloInicioCheckout({ plano: "pro", ciclo: "monthly", valor: 79.8 });
    expect(w.fbq).toBeUndefined();
  });

  it("inicializa uma vez, desliga o PageView automático e mede eventos personalizados", () => {
    medirMetaVelo("PageView");
    window.history.replaceState({}, "", "/cadastro");
    medirMetaVelo("PageView");
    expect(queue().filter((args) => args[0] === "init")).toEqual([
      ["init", VELO_META_PIXEL_ID],
      ["init", VELO_META_PIXEL_ID_BM2],
    ]);
    expect((w.fbq as { disablePushState?: boolean }).disablePushState).toBe(true);
    // 2 visitas × 2 pixels
    expect(queue().filter((args) => args[2] === "PageView")).toHaveLength(4);
    medirMetaVelo("landing_clique_criar_conta", { local: "hero" }, true);
    expect(queue()).toContainEqual(["trackSingleCustom", VELO_META_PIXEL_ID, "landing_clique_criar_conta", { local: "hero" }]);
  });

  it("Lead, cadastro com eventID, checkout no painel e compra uma vez só", async () => {
    metaVeloCliqueCadastro("cta_hero_signup_click");
    metaVeloCadastroConcluido("user-1");
    window.history.replaceState({}, "", "/dashboard"); // modal de planos do painel
    metaVeloInicioCheckout({ plano: "pro", ciclo: "monthly", valor: 79.8 });
    window.history.replaceState({}, "", "/assinatura/confirmada?plan=pro&cycle=monthly&sid=sub-123");
    await metaVeloCompraConcluida(pago);
    await metaVeloCompraConcluida(pago); // F5
    expect(eventosVelo()).toEqual(["Lead", "CompleteRegistration", "InitiateCheckout", "Purchase", "Subscribe"]);
    const cadastro = queue().find((a) => a[2] === "CompleteRegistration")!;
    expect(cadastro[4]).toEqual({ eventID: "cadastro_user-1" });
    const compra = queue().find((a) => a[2] === "Purchase")!;
    expect(compra[3]).toMatchObject({ value: 79.8, currency: "BRL", content_ids: ["velo_pro_monthly"] });
    expect(compra[4]).toEqual({ eventID: "purchase_sub-123" });
  });

  it("sem ?sid= não manda Purchase pelo navegador", async () => {
    metaVeloInicioCheckout({ plano: "pro", ciclo: "monthly", valor: 79.8 });
    window.history.replaceState({}, "", "/assinatura/confirmada?plan=pro&cycle=monthly");
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    await metaVeloCompraConcluida(pago);
    expect(aviso).toHaveBeenCalledTimes(1);
    aviso.mockRestore();
    expect(eventosVelo()).toEqual(["InitiateCheckout"]);
  });

  it("vitalício conta Purchase sem Subscribe", async () => {
    metaVeloInicioCheckout({ plano: "base", ciclo: "lifetime", valor: 89.9 });
    window.history.replaceState({}, "", "/assinatura/confirmada?cycle=lifetime&sid=sub-9");
    await metaVeloCompraConcluida(pago);
    expect(eventosVelo()).toEqual(["InitiateCheckout", "Purchase"]);
  });

  it("sem checkout iniciado não conta compra", async () => {
    window.history.replaceState({}, "", "/assinatura/confirmada?sid=sub-1");
    medirMetaVelo("PageView");
    await metaVeloCompraConcluida(pago);
    expect(eventosVelo()).toEqual(["PageView"]);
  });

  it("assinatura não paga (pending que não virou, sid falso) não manda Purchase e guarda o checkout", async () => {
    metaVeloInicioCheckout({ plano: "pro", ciclo: "monthly", valor: 79.8 });
    window.history.replaceState({}, "", "/assinatura/confirmada?plan=pro&cycle=monthly&sid=sid-falso");
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const confirmar = vi.fn(async () => false);
    await metaVeloCompraConcluida(confirmar);
    expect(confirmar).toHaveBeenCalledWith("sid-falso");
    expect(eventosVelo()).toEqual(["InitiateCheckout"]);
    // Checkout continua guardado: se o pagamento entrar e a pessoa voltar, ainda conta.
    await metaVeloCompraConcluida(pago);
    aviso.mockRestore();
    expect(eventosVelo()).toEqual(["InitiateCheckout", "Purchase", "Subscribe"]);
  });

  it("duas conferências ao mesmo tempo contam uma compra só", async () => {
    metaVeloInicioCheckout({ plano: "pro", ciclo: "monthly", valor: 79.8 });
    window.history.replaceState({}, "", "/assinatura/confirmada?plan=pro&cycle=monthly&sid=sub-2");
    await Promise.all([metaVeloCompraConcluida(pago), metaVeloCompraConcluida(pago)]);
    expect(eventosVelo().filter((e) => e === "Purchase")).toHaveLength(1);
  });

  it("o pixel do BM 2 recebe os mesmos eventos, com o mesmo eventID", async () => {
    expect(VELO_META_PIXEL_ID_BM2).toBe("1055667737560092");
    const eventosBm2 = () =>
      queue().filter((a) => String(a[0]).startsWith("trackSingle") && a[1] === VELO_META_PIXEL_ID_BM2);
    metaVeloCliqueCadastro("cta_hero_signup_click");
    metaVeloCadastroConcluido("user-3");
    metaVeloInicioCheckout({ plano: "pro", ciclo: "monthly", valor: 79.8 });
    window.history.replaceState({}, "", "/assinatura/confirmada?plan=pro&cycle=monthly&sid=sub-7");
    await metaVeloCompraConcluida(pago);
    expect(eventosBm2().map((a) => a[2])).toEqual(eventosVelo());
    expect(eventosBm2().map((a) => a[2])).toEqual(["Lead", "CompleteRegistration", "InitiateCheckout", "Purchase", "Subscribe"]);
    expect(eventosBm2().find((a) => a[2] === "Purchase")![4]).toEqual({ eventID: "purchase_sub-7" });
    // Um seller não recebe nada da Velo, nem pelo BM 2.
    expect(queue().filter((a) => a[1] !== VELO_META_PIXEL_ID && a[1] !== VELO_META_PIXEL_ID_BM2 && a[0] !== "init")).toHaveLength(0);
  });

  it("roda no funil /vender", () => {
    expect(rotaTemPixelMeta("/vender")).toBe(true);
  });

  it("cadastro pelo Google mede mesmo fora das rotas do pixel", () => {
    window.history.replaceState({}, "", "/dashboard");
    metaVeloCadastroConcluido("user-2", { forcar: true });
    expect(eventosVelo()).toEqual(["CompleteRegistration"]);
  });
});
