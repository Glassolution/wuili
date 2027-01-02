import { readFileSync } from "node:fs";
import { matchPath } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { caminhosDaVelo, nomeDoQuadro, type Aparelho } from "@/lib/lousa/fluxo";
import { ETAPAS_DO_VENDER } from "@/lib/fluxoDoVender";
import { QUESTIONS } from "@/lib/perguntasDoQuiz";

const ler = (arquivo: string) => readFileSync(arquivo, "utf8");
const telasDe = (aparelho: Aparelho, funilAtivo = false) =>
  caminhosDaVelo({ aparelho, produtoId: "produto-1", funilAtivo }).flatMap((caminho) => caminho.telas);

/** Rotas de src/App.tsx, já com o /dashboard na frente das que ficam dentro dele. */
const rotasDoApp = () => {
  const app = ler("src/App.tsx");
  const painel = app.slice(app.indexOf('path="/dashboard"'));
  const caminhos = (texto: string) => [...texto.matchAll(/path="([^"*]+)"/g)].map((m) => m[1]);
  return [
    ...caminhos(app).filter((rota) => rota.startsWith("/")),
    ...caminhos(painel.slice(0, painel.indexOf("\n              </Route>"))).filter((rota) => !rota.startsWith("/")).map((rota) => `/dashboard/${rota}`),
  ];
};

describe("fluxo da lousa", () => {
  it.each(["celular", "computador"] as const)("abre só rotas que existem no app (%s)", (aparelho) => {
    const rotas = rotasDoApp();
    for (const tela of telasDe(aparelho, true)) {
      if (!tela.rota) continue;
      const caminho = tela.rota.split("?")[0];
      expect(rotas.some((rota) => matchPath(rota, caminho)), `${tela.id}: ${caminho}`).toBe(true);
    }
  });

  it("começa na página inicial, configura o anúncio antes de pagar e não repete tela", () => {
    const ids = telasDe("celular").map((tela) => tela.id);
    expect(ids[0]).toBe("landing");
    expect(ids.slice(0, 4)).toEqual(["landing", "email", "conta", "boas-vindas"]);
    const fim = ids.indexOf("pagamento");
    expect(ids.slice(fim - 5, fim)).toEqual(["catalogo", "produto", "publicar-detalhes", "publicar-revisao", "planos"]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("só as telas depois do pagamento abrem como quem já pagou", () => {
    const telas = telasDe("celular");
    const pagamento = telas.findIndex((tela) => tela.id === "pagamento");
    telas.forEach((tela, i) => {
      expect(Boolean(tela.pago), tela.id).toBe(i > pagamento);
    });
  });

  it("mostra uma tela para cada pergunta das boas-vindas, na ordem", () => {
    const ids = telasDe("computador").map((tela) => tela.id);
    const posicoes = QUESTIONS.map((pergunta) => ids.indexOf(`quiz-${pergunta.id}`));
    expect(posicoes.every((posicao) => posicao > 0)).toBe(true);
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes);
  });

  it("os botões que levam a cada tela ainda existem", () => {
    const codigo = [
      "src/pages/LoginPage.tsx",
      "src/components/onboarding/OnboardingModal.tsx",
      "src/lib/perguntasDoQuiz.ts",
      "src/components/dashboard/ImportProductModal.tsx",
    ]
      .map(ler)
      .join("\n");
    for (const tela of telasDe("celular")) {
      for (const passo of tela.passos ?? []) {
        if ("clicar" in passo) expect(codigo, `${tela.id}: ${passo.clicar}`).toContain(passo.clicar);
      }
    }
  });

  it("o funil /vender só entra quando está ligado, com as etapas da própria página", () => {
    expect(telasDe("celular").some((tela) => tela.id.startsWith("vender-"))).toBe(false);
    const pagina = ler("src/pages/VenderPage.tsx");
    const lista = pagina.slice(pagina.indexOf("const etapas = useMemo"), pagina.indexOf("] as IdDaEtapa[]"));
    const naPagina = [...lista.replace(/\/\/.*$/gm, "").matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);
    expect(ETAPAS_DO_VENDER.map((etapa) => etapa.id)).toEqual(naPagina);
    const naLousa = telasDe("celular", true).filter((tela) => tela.rota === "/vender");
    expect(naLousa.map((tela) => tela.sessao?.velo_vender_etapa)).toEqual(naPagina);
  });
});

/** Roda o arquivo do quadro numa janela falsa, como o navegador faria. */
const abrirAmbiente = (origemDaMae: string, nome: string) => {
  const real = { token: JSON.stringify({ access_token: "cracha-do-admin" }) };
  const chamadas: Request[] = [];
  const janela = Object.create(window) as Window & Record<string, unknown>;
  const definir = (chave: string, valor: unknown) => Object.defineProperty(janela, chave, { configurable: true, writable: true, value: valor });
  definir("parent", { location: { origin: origemDaMae }, postMessage: () => {} });
  definir("name", nome);
  definir("location", { origin: "https://velo.teste", href: "https://velo.teste/" });
  definir("localStorage", { getItem: (k: string) => (k === "sb-banco-auth-token" ? real.token : null) });
  definir("sessionStorage", {});
  definir("matchMedia", () => ({ matches: false }));
  definir("innerHeight", 844);
  definir("innerWidth", 390);
  definir("fetch", async (pedido: Request) => {
    chamadas.push(pedido);
    return new Response("[]");
  });
  const navegador = {} as Record<string, unknown>;
  const documento = document.implementation.createHTMLDocument("quadro");
  const rodar = new Function("window", "navigator", "document", "location", ler("public/lousa-ambiente.js"));
  const srcOriginal = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, "src")!;
  const focoOriginal = HTMLElement.prototype.focus;
  const rolarOriginal = Element.prototype.scrollIntoView;
  rodar(janela, navegador, documento, janela.location);
  Object.defineProperty(HTMLScriptElement.prototype, "src", srcOriginal);
  HTMLElement.prototype.focus = focoOriginal;
  Element.prototype.scrollIntoView = rolarOriginal;
  return { janela, navegador, chamadas };
};

describe("ambiente isolado dos quadros", () => {
  const banco = "https://banco.supabase.co";
  const nome = nomeDoQuadro({ id: "catalogo", nome: "Catálogo", rota: "/dashboard/catalogo", logado: true }, banco);

  it("não faz nada fora da lousa nem dentro de outro site", () => {
    expect(abrirAmbiente("https://outro.site", nome).navegador.globalPrivacyControl).toBeUndefined();
    expect(abrirAmbiente("https://velo.teste", "qualquer").navegador.globalPrivacyControl).toBeUndefined();
  });

  it("troca o login do admin pelo cliente de demonstração, sem tocar no de verdade", () => {
    const { janela, navegador } = abrirAmbiente("https://velo.teste", nome);
    const sessao = janela.localStorage.getItem("sb-banco-auth-token")!;
    expect(sessao).toContain("demonstracao");
    expect(sessao).not.toContain("cracha-do-admin");
    expect(Object.keys(janela.localStorage)).toContain("sb-banco-auth-token");
    expect(janela.BroadcastChannel).toBeUndefined();
    expect(navegador.globalPrivacyControl).toBe(true);
  });

  it("não deixa sair gravação, medição, cobrança nem chamada para outro site", async () => {
    const { janela, chamadas } = abrirAmbiente("https://velo.teste", nome);
    const post = { method: "POST", body: "{}" };
    await janela.fetch(`${banco}/rest/v1/landing_events`, post);
    await janela.fetch(`${banco}/rest/v1/catalog_products`, { method: "PATCH", body: "{}" });
    await janela.fetch(`${banco}/rest/v1/profiles?select=*`);
    await janela.fetch(`${banco}/functions/v1/validapay-checkout`, post);
    await janela.fetch(`${banco}/auth/v1/logout`, post);
    await janela.fetch("https://www.facebook.com/tr");
    expect(chamadas).toHaveLength(0);
  });

  it("lê o catálogo de verdade com o acesso do admin", async () => {
    const { janela, chamadas } = abrirAmbiente("https://velo.teste", nome);
    await janela.fetch(`${banco}/rest/v1/catalog_products?select=*`, { headers: { authorization: "Bearer x.demonstracao" } });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].headers.get("authorization")).toBe("Bearer cracha-do-admin");
  });
});
