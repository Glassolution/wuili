import { describe, expect, it } from "vitest";
import { juntarOrigem, linkAbrirNoChrome, parametrosDeOrigem } from "./origemVisitante";

const VID = "3f2b8c1e-4a5d-4e6f-9a7b-1c2d3e4f5a6b";

describe("URL de saída leva a origem", () => {
  it("mantém | e espaços dos macros da Meta", () => {
    const p = parametrosDeOrigem(
      { utm_source: "FB", utm_campaign: "Campanha Nov|120211", utm_medium: "Conjunto A|987", fbclid: "IwAR1", vid: VID },
      new URLSearchParams(),
    );
    const url = juntarOrigem("/login?novo=1", p);
    const lida = new URLSearchParams(url.split("?")[1]);
    expect(lida.get("novo")).toBe("1");
    expect(lida.get("utm_source")).toBe("FB");
    expect(lida.get("utm_campaign")).toBe("Campanha Nov|120211");
    expect(lida.get("utm_medium")).toBe("Conjunto A|987");
    expect(lida.get("fbclid")).toBe("IwAR1");
    expect(lida.get("vid")).toBe(VID);
  });

  it("URL atual vence o guardado e vid inválido é descartado", () => {
    const p = parametrosDeOrigem({ utm_source: "velho", vid: "nao-e-uuid" }, new URLSearchParams("utm_source=ig"));
    expect(p.get("utm_source")).toBe("ig");
    expect(p.has("vid")).toBe(false);
  });

  it("não troca parâmetro que o destino já tem", () => {
    expect(juntarOrigem("/x?utm_source=A", new URLSearchParams("utm_source=B&vid=" + VID))).toBe(`/x?utm_source=A&vid=${VID}`);
  });

  it("sem origem, o destino fica igual", () => {
    expect(juntarOrigem("/login?novo=1", new URLSearchParams())).toBe("/login?novo=1");
  });

  it("Android abre o Chrome com a query inteira; iPhone não tem link", () => {
    const url = `https://www.velods.com.br/login?utm_source=FB&vid=${VID}`;
    expect(linkAbrirNoChrome(url, "Mozilla/5.0 (Linux; Android 14) Instagram")).toContain(`intent://www.velods.com.br/login?utm_source=FB&vid=${VID}#Intent`);
    expect(linkAbrirNoChrome(url, "Mozilla/5.0 (iPhone) Instagram")).toBeNull();
  });
});

import { PRIMEIRO_TOQUE_VALIDADE_MS, captureOrigin, limparUtm, primeiroToqueVigente, readOrigin } from "./signupFunnel";

describe("first-touch por 30 dias", () => {
  const agora = Date.UTC(2026, 10, 30);
  it("UTM guardada há 29 dias está protegida; há 31 dias, não", () => {
    const dia = 24 * 60 * 60 * 1000;
    expect(primeiroToqueVigente({ utm_source: "FB", origem_capturada_em: new Date(agora - 29 * dia).toISOString() }, agora)).toBe(true);
    expect(primeiroToqueVigente({ utm_source: "FB", origem_capturada_em: new Date(agora - 31 * dia).toISOString() }, agora)).toBe(false);
    expect(PRIMEIRO_TOQUE_VALIDADE_MS).toBe(30 * dia);
  });
  it("registro antigo sem data não é protegido", () => {
    expect(primeiroToqueVigente({ utm_source: "FB", origem_capturada_em: null }, agora)).toBe(false);
  });
  it("placeholder antigo também não protege o primeiro toque", () => {
    expect(primeiroToqueVigente({ utm_source: "{{campaign.name}}", origem_capturada_em: new Date(agora).toISOString() }, agora)).toBe(false);
  });
  it("segunda visita com outra UTM não troca a primeira", () => {
    localStorage.clear();
    window.history.replaceState({}, "", "/?utm_source=FB&utm_campaign=Camp%7C1");
    captureOrigin();
    window.history.replaceState({}, "", "/?utm_source=google&utm_campaign=Outra");
    captureOrigin();
    expect(readOrigin().utm_source).toBe("FB");
    expect(readOrigin().utm_campaign).toBe("Camp|1");
    expect(JSON.parse(localStorage.getItem("velo_signup_origin_last") ?? "{}").utm_source).toBe("google");
  });
});

describe("placeholders de UTM", () => {
  it("descarta macros literais e codificadas, mas preserva campanha válida", () => {
    const placeholders = [
      "{{campaign.name}}|{{campaign.id}}",
      "{{adset.name}}|{{adset.id}}",
      "{{ad.name}}|{{ad.id}}",
      "{{placement}}",
      "{campaign_name}",
      "%7Bcampaign_name%7D",
    ];
    for (const placeholder of placeholders) expect(limparUtm(placeholder)).toBeNull();
    expect(limparUtm("Velo modelos 04|120253447419590351")).toBe("Velo modelos 04|120253447419590351");
  });

  it("captura placeholders como ausentes e deixa um clique válido posterior corrigir a origem", () => {
    localStorage.clear();
    const placeholders = {
      utm_source: "FB",
      utm_campaign: "{{campaign.name}}|{{campaign.id}}",
      utm_medium: "{{adset.name}}|{{adset.id}}",
      utm_content: "{{ad.name}}|{{ad.id}}",
      utm_term: "{{placement}}",
    };
    window.history.replaceState({}, "", `/?${new URLSearchParams(placeholders)}`);
    captureOrigin();
    expect(readOrigin()).toMatchObject({
      utm_source: "FB",
      utm_campaign: null,
      utm_medium: null,
      utm_content: null,
      utm_term: null,
      origem_capturada_em: expect.any(String),
    });

    localStorage.clear();
    window.history.replaceState({}, "", `/?${new URLSearchParams({ ...placeholders, utm_source: "{{campaign_name}}" })}`);
    captureOrigin();
    expect(readOrigin()).toMatchObject({
      utm_source: null,
      utm_campaign: null,
      utm_medium: null,
      utm_content: null,
      utm_term: null,
      origem_capturada_em: null,
    });

    window.history.replaceState({}, "", `/?${new URLSearchParams({
      utm_source: "FB",
      utm_campaign: "Velo modelos 04|120253447419590351",
    })}`);
    captureOrigin();
    expect(readOrigin().utm_source).toBe("FB");
    expect(readOrigin().utm_campaign).toBe("Velo modelos 04|120253447419590351");
  });
});
