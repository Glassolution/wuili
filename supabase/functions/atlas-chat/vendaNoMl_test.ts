import { assert, assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { acharNicho, PERGUNTA_DO_NICHO, querVenderNoMl, responderVendaNoMl } from "./vendaNoMl.ts";
import { PROMPT_DO_AGENTE } from "./agente/prompt.ts";

const contagem = () => Promise.resolve(new Map([["pets", 7], ["beleza-cosmeticos", 27], ["decoracao", 139]]));

Deno.test("reconhece quem quer vender no ML e ignora o resto", () => {
  assertEquals(querVenderNoMl("quero vender no mercado livre"), true);
  assertEquals(querVenderNoMl("Me ajuda a achar um produto para vender de cozinha"), true);
  assertEquals(querVenderNoMl("como conectar o mercado livre?"), false);
  assertEquals(querVenderNoMl("quero criar uma loja de roupas"), false);
});

Deno.test("acha o nicho por palavra inteira", () => {
  assertEquals(acharNicho("Quero vender acessórios para pet no Mercado Livre")?.id, "pets");
  assertEquals(acharNicho("quero vender no mercado livre"), null);
});

Deno.test("sem nicho pergunta; com nicho abre a vitrine; produto vira anúncio", async () => {
  const base = { ultimaDoAtlas: "", produto: null, nome: "Ana", contarNichos: contagem };
  const pergunta = await responderVendaNoMl({ ...base, mensagem: "quero vender no mercado livre" });
  assertEquals(pergunta?.message.includes(PERGUNTA_DO_NICHO), true);
  assertEquals(pergunta?.actions.length, 0);
  assertEquals(pergunta?.message.includes("Decoração\nBeleza e cosméticos"), true);

  const vitrine = await responderVendaNoMl({ ...base, mensagem: "beleza", ultimaDoAtlas: pergunta!.message });
  assertEquals(vitrine?.actions[0].type, "open_showcase");

  const poucos = await responderVendaNoMl({ ...base, mensagem: "quero vender coisas de pet no mercado livre" });
  assertEquals(poucos?.message.includes("poucos produtos de Pets"), true);

  const anuncio = await responderVendaNoMl({ ...base, mensagem: "Escolhi", produto: { id: "p1", nome: "Escova" } });
  assertEquals(anuncio?.actions[0].type, "ml_listing");

  assertEquals(await responderVendaNoMl({ ...base, mensagem: "oi, tudo bem?" }), null);
});

Deno.test("prompt separa criação de loja de produtos para anúncio", () => {
  assert(PROMPT_DO_AGENTE.includes("nunca use preparar_anuncio nesse caminho"));
  assert(PROMPT_DO_AGENTE.includes("Não mostre produtos para publicar"));
});

Deno.test("pedido de loja depois da pergunta de venda não abre vitrine nem anúncio", async () => {
  const resposta = await responderVendaNoMl({
    mensagem: "quero criar uma loja de produtos eletronicos",
    ultimaDoAtlas: `Bora vender!\n\n${PERGUNTA_DO_NICHO}`,
    produto: null,
    nome: null,
    contarNichos: async () => { throw new Error("não deve consultar a vitrine"); },
  });
  assertEquals(resposta, null);
});
