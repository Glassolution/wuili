import { describe, expect, it } from "vitest";
import { classificarTrafego } from "./tipoDeTrafego";
import { summarize, type AccessData } from "./adminRastreioAcessos";

const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";

describe("classificarTrafego", () => {
  it("pessoa comum no site é visitante real", () => {
    expect(classificarTrafego({ userAgent: chrome, hostname: "velods.com.br", referrer: "https://www.google.com/" })).toBe("real");
  });
  it("navegador controlado por programa é automático", () => {
    expect(classificarTrafego({ webdriver: true, userAgent: chrome, hostname: "velods.com.br" })).toBe("automatico");
    expect(classificarTrafego({ userAgent: "Mozilla/5.0 HeadlessChrome/131.0", hostname: "velods.com.br" })).toBe("automatico");
    expect(classificarTrafego({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)", hostname: "velods.com.br" })).toBe("automatico");
  });
  it("celular de marca com 'bot' no nome não vira robô", () => {
    expect(classificarTrafego({ userAgent: "Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) Chrome/120 Mobile", hostname: "velods.com.br" })).toBe("real");
  });
  it("endereço de teste e navegador do admin são internos", () => {
    expect(classificarTrafego({ userAgent: chrome, hostname: "localhost" })).toBe("interno");
    expect(classificarTrafego({ userAgent: chrome, hostname: "id-preview--abc.lovable.app" })).toBe("interno");
    expect(classificarTrafego({ userAgent: chrome, hostname: "velods.com.br", referrer: "http://localhost:5173/" })).toBe("interno");
    expect(classificarTrafego({ userAgent: chrome, hostname: "velods.com.br", marcadoInterno: true })).toBe("interno");
  });
});

describe("summarize", () => {
  it("conta só visitantes reais e mostra os outros à parte", () => {
    const em = "2026-12-22T15:00:00Z";
    const data: AccessData = {
      visits: [
        { visitor_id: "a", device: "mobile", created_at: em, tipo: "real" },
        { visitor_id: "a", device: "mobile", created_at: em, tipo: "real" },
        { visitor_id: "b", device: "desktop", created_at: em, tipo: "automatico" },
        { visitor_id: "c", device: "desktop", created_at: em, tipo: "automatico" },
        { visitor_id: "d", device: "desktop", created_at: em, tipo: "interno" },
      ],
      sessions: [],
      signups: [],
    };
    const total = summarize(data, Date.parse("2026-12-22T00:00:00Z"), Date.parse("2026-12-23T00:00:00Z"));
    expect(total.visitantes).toBe(1);
    expect(total.automaticos).toBe(2);
    expect(total.internos).toBe(1);
  });
});
