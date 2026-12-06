import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { ATLAS_FAQ } from "../_shared/atlas-faq.ts";
import { comecarLoja, continuarLoja, type BriefingDaLoja, type RespostaDaLoja } from "./roteiroDaLoja.ts";
import { montarAnuncio, mostrarVitrine, perguntarNicho } from "./vendaNoMl.ts";

const contarFrases = (texto: string) => (texto.match(/[.!?](?=\s|$)/g) ?? []).length;
const contarEmojis = (texto: string) => (texto.match(/\p{Extended_Pictographic}/gu) ?? []).length;

const assertFalaCurta = (texto: string) => {
  assert(!/[-–—]/u.test(texto), `hífen ou travessão em: ${texto}`);
  assert(contarFrases(texto) <= 3, `mais de 3 frases em: ${texto}`);
  assert(contarEmojis(texto) <= 1, `mais de um emoji em: ${texto}`);
};

Deno.test("todas as respostas fixas do FAQ seguem a escrita curta", () => {
  for (const item of ATLAS_FAQ) assertFalaCurta(item.message);
});

Deno.test("venda no ML usa no máximo quatro opções e falas curtas", () => {
  const pergunta = perguntarNicho(["Decoração", "Beleza", "Pets", "Roupas", "Bebês"], "Ana");
  assertFalaCurta(pergunta.message);
  assert(pergunta.message.includes("Decoração\nBeleza\nPets\nRoupas"));
  assert(!pergunta.message.includes("Bebês"));
  assertEquals(pergunta.actions.length, 0);

  const vitrine = mostrarVitrine(null, "Ana");
  assertFalaCurta(vitrine.message);
  assertEquals(vitrine.actions[0].type, "open_showcase");
  assertEquals(vitrine.actions.some((acao) => acao.type === "quick_reply"), false);

  const anuncio = montarAnuncio({ id: "p1", nome: "Escova" }, "Ana");
  assertFalaCurta(anuncio.message);
  assert(anuncio.message.includes("**Escova**"));
});

Deno.test("roteiro de loja inteiro mantém no máximo três frases por resposta", async () => {
  const respostas: RespostaDaLoja[] = [comecarLoja("Quero uma loja de roupas fitness")];
  const passo = async (b: BriefingDaLoja, texto: string) => {
    const resposta = await continuarLoja(texto, b, async () => 5, {
      listarCategorias: async () => [{ nome: "Fones de Ouvido", quantidade: 12 }],
      contarProdutos: async () => 12,
      buscarProdutos: async () => [{ product_id: "prod-1", product: { id: "prod-1", title: "Fone", image_url: null, margin_percent: null, suggested_price: 50, route: "/dashboard/catalogo/prod-1" } }],
    });
    assert(resposta);
    respostas.push(resposta);
    return resposta;
  };

  let atual = respostas[0];
  atual = await passo(atual.briefing!, "Já tenho uma marca");
  atual = await passo(atual.briefing!, "Fit Mov");
  atual = await passo(atual.briefing!, "Enviei a minha logo");
  atual = await passo(atual.briefing!, "Minhas cores: verde e creme");
  atual = await passo(atual.briefing!, "Não sei a fonte");
  atual = await passo(atual.briefing!, "mulheres que treinam cedo");
  atual = await passo(atual.briefing!, "Ousada");
  atual = await passo(atual.briefing!, "Pular");
  atual = await passo(atual.briefing!, "Os dois");
  atual = await passo(atual.briefing!, "Fones de Ouvido");
  atual = (await continuarLoja("Escolhe por mim", atual.briefing!, async () => 5, {
    listarCategorias: async () => [{ nome: "Fones de Ouvido", quantidade: 12 }],
    contarProdutos: async () => 12,
    buscarProdutos: async () => [],
  }, { ativa: true }))!;
  respostas.push(atual);
  await passo(atual.briefing!, "Legging\nTop");

  assertEquals(respostas.length, 13);
  for (const resposta of respostas) assertFalaCurta(resposta.message);
});

Deno.test("roteiro sem marca, com sugestão de nomes e serviço, também fica curto", async () => {
  let r = comecarLoja("Quero criar um site para minha barbearia");
  const todas = [r];
  for (const t of ["Ainda não tenho", "Me sugere nomes", "Navalha", "Ainda não sei", "Elegante", "Preto e dourado", "Pular", "Corte, Barba"]) {
    r = (await continuarLoja(t, r.briefing!, async () => 5))!;
    todas.push(r);
  }
  assertEquals(r.briefing!.etapa, "resumo");
  for (const resposta of todas) assertFalaCurta(resposta.message);
});
