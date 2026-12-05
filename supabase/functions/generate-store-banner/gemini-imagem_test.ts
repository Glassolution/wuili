import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { baixarFotoDoProduto, fotoDeProdutoPermitida, gerarNoGemini, imagemDaResposta, MODELO_RAPIDO, MODELOS_PRO, pedidoDoGemini, tentativasDoGemini } from "./gemini-imagem.ts";

Deno.test("pede só imagem e manda proporção/tamanho quando houver", () => {
  const corpo = pedidoDoGemini("cena", { aspectRatio: "16:9", imageSize: "2K" });
  assertEquals(corpo.generationConfig, { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9", imageSize: "2K" } });
  assertEquals(pedidoDoGemini("cena", null).generationConfig, { responseModalities: ["IMAGE"] });
});

Deno.test("lê a imagem da resposta como data URL e ignora texto", () => {
  const url = imagemDaResposta({ candidates: [{ content: { parts: [{}, { inlineData: { mimeType: "image/png", data: "AAAA" } }] } }] });
  assertEquals(url, "data:image/png;base64,AAAA");
  assertEquals(imagemDaResposta({ candidates: [] }), null);
});

Deno.test("usa a chave no cabeçalho, nunca na URL, e não expõe o corpo do erro", async () => {
  let chamada: { url: string; init?: RequestInit } | null = null;
  const fetchFalso = ((url: string, init?: RequestInit) => {
    chamada = { url, init };
    return Promise.resolve(new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "prompt..." } }), { status: 429 }));
  }) as typeof fetch;
  const r = await gerarNoGemini("chave-teste", "gemini-2.5-flash-image", "cena", null, fetchFalso);
  assertEquals(r, { ok: false, status: 429, motivo: "RESOURCE_EXHAUSTED" });
  assertEquals(chamada!.url.includes("chave-teste"), false);
  assertEquals((chamada!.init!.headers as Record<string, string>)["x-goog-api-key"], "chave-teste");
});

Deno.test("recusa e resposta sem imagem viram falha", async () => {
  const resposta = (corpo: unknown) => (() => Promise.resolve(new Response(JSON.stringify(corpo)))) as unknown as typeof fetch;
  assertEquals(await gerarNoGemini("k", "m", "p", null, resposta({ promptFeedback: { blockReason: "SAFETY" } })), { ok: false, status: 400, motivo: "recusa_SAFETY" });
  assertEquals(await gerarNoGemini("k", "m", "p", null, resposta({ candidates: [{ finishReason: "STOP", content: { parts: [] } }] })), { ok: false, status: 502, motivo: "sem_imagem_STOP" });
});

Deno.test("falha de rede vira resultado, não exceção", async () => {
  const quebrado = (() => Promise.reject(new TypeError("network"))) as unknown as typeof fetch;
  assertEquals(await gerarNoGemini("k", "m", "p", null, quebrado), { ok: false, status: 0, motivo: "rede" });
});

Deno.test("custo: só a capa em tela cheia começa no Pro; cards e atalhos começam no Flash", () => {
  const detalhe = tentativasDoGemini("detalhe");
  assertEquals(detalhe[0], [MODELO_RAPIDO, { aspectRatio: "4:3" }]);
  assertEquals(detalhe.slice(1).map(([m]) => m), MODELOS_PRO);
  assertEquals(tentativasDoGemini("telaCheia")[0], [MODELOS_PRO[0], { aspectRatio: "16:9", imageSize: "2K" }]);
  assertEquals(tentativasDoGemini("padrao"), [[MODELO_RAPIDO, null]]);
});

Deno.test("estúdio: manda a foto antes do texto e usa o Flash quadrado primeiro", () => {
  const corpo = pedidoDoGemini("trate", { aspectRatio: "1:1" }, { mimeType: "image/png", data: "QQ==" });
  assertEquals(corpo.contents[0].parts, [{ inlineData: { mimeType: "image/png", data: "QQ==" } }, { text: "trate" }]);
  assertEquals(tentativasDoGemini("estudio")[0], [MODELO_RAPIDO, { aspectRatio: "1:1" }]);
});

Deno.test("estúdio: só baixa foto de endereço https público", async () => {
  assertEquals(fotoDeProdutoPermitida("https://cdn.loja.com/a.jpg"), true);
  for (const ruim of ["http://cdn.loja.com/a.jpg", "https://localhost/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://interno/a.png", "https://x.internal/a.png", "https://u:s@cdn.com/a.png", "nada"])
    assertEquals(fotoDeProdutoPermitida(ruim), false, ruim);
  const texto = (() => Promise.resolve(new Response("oi", { headers: { "content-type": "text/html" } }))) as typeof fetch;
  assertEquals(await baixarFotoDoProduto("https://cdn.loja.com/a.jpg", texto), null);
  const png = (() => Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } }))) as typeof fetch;
  assertEquals(await baixarFotoDoProduto("https://cdn.loja.com/a.png", png), { mimeType: "image/png", data: "AQID" });
});
