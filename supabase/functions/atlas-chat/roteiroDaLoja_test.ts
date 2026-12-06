import { assertEquals, assert } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { comecarLoja, continuarLoja, pedeLoja, type BriefingDaLoja, type ConsultaCatalogo } from "./roteiroDaLoja.ts";

const contar = async () => 5;
const produtosParaEscolher = ["Fone A", "Fone B", "Caixa C", "Fone D"].map((title, indice) => {
  const id = `prod-${indice + 1}`;
  return { product_id: id, product: { id, title, image_url: null, margin_percent: null, suggested_price: 50 + indice, route: `/dashboard/catalogo/${id}` } };
});
const catalogo: ConsultaCatalogo = {
  listarCategorias: async () => [
    { nome: "Casa e Utensílios Domésticos", quantidade: 30 },
    { nome: "Fones de Ouvido", quantidade: 12 },
    { nome: "Caixas de Som", quantidade: 7 },
  ],
  contarProdutos: async (categorias) => {
    const totais: Record<string, number> = { "Casa e Utensílios Domésticos": 30, "Fones de Ouvido": 12, "Caixas de Som": 7 };
    return categorias.length ? categorias.reduce((total, nome) => total + (totais[nome] ?? 0), 0) : 49;
  },
  buscarProdutos: async () => produtosParaEscolher,
};
const passo = async (b: BriefingDaLoja, t: string) => (await continuarLoja(t, b, contar, catalogo))!;

Deno.test("loja com marca: marca → cores → fonte → público → estilo → diferencial → produtos → resumo", async () => {
  let r = comecarLoja("Quero uma loja de roupas fitness");
  assertEquals(r.briefing!.etapa, "marca");
  assert(r.message.includes("Você já tem uma marca ou loja?"));
  r = await passo(r.briefing!, "Já tenho uma marca");
  assertEquals(r.briefing!.marca, { tem: true });
  assertEquals(r.briefing!.etapa, "nome");
  assertEquals(r.message, "Ótimo, vou usar a cara da sua marca.\n\nQual é o nome da sua marca?");
  r = await passo(r.briefing!, 'O nome é "Fit Mov"');
  assertEquals(r.briefing!.nomeDaLoja, "Fit Mov");
  assertEquals(r.briefing!.etapa, "logo");
  assert(r.message.includes("Toca em Enviar logo aqui embaixo"));
  assertEquals(r.actions, []);
  r = await passo(r.briefing!, "Enviei a minha logo");
  assertEquals(r.briefing!.temLogo, true);
  assertEquals(r.briefing!.etapa, "cores");
  r = await passo(r.briefing!, "Minhas cores: verde (#2F7D46) e creme (#F5F0E6)");
  assertEquals(r.briefing!.cores, "verde (#2F7D46) e creme (#F5F0E6)");
  assertEquals(r.briefing!.etapa, "fonte");
  r = await passo(r.briefing!, "Não sei a fonte");
  assertEquals(r.briefing!.marca, { tem: true, fonte: null });
  assertEquals(r.briefing!.etapa, "publico");
  r = await passo(r.briefing!, "mulheres que treinam cedo");
  assertEquals(r.briefing!.etapa, "estilo");
  r = await passo(r.briefing!, "Ousada");
  assertEquals(r.briefing!.estilo, "Ousada");
  assertEquals(r.briefing!.etapa, "diferencial");
  r = await passo(r.briefing!, "Pular");
  assertEquals(r.briefing!.diferencial, null);
  assertEquals(r.briefing!.etapa, "produtos");
  r = await passo(r.briefing!, "Os dois");
  assertEquals(r.briefing!.etapa, "categorias");
  assert(r.message.includes("Que tipos de produto do catálogo você quer na loja?"));
  r = await passo(r.briefing!, "Fones de Ouvido");
  assertEquals(r.briefing!.categorias, ["Fones de Ouvido"]);
  assertEquals(r.actions[0].type, "store_products");
  r = (await continuarLoja("Escolhe por mim", r.briefing!, contar, catalogo, { ativa: true }))!;
  assertEquals(r.briefing!.produtosEscolhidos, []);
  assertEquals(r.briefing!.etapa, "oferta");
  assert(r.message.includes("Quais produtos próprios você vai vender além dos do catálogo?"));
  assert(r.message.includes("Vestido midi canelado"));
  r = await passo(r.briefing!, "Legging cintura alta R$ 89\nTop de alta sustentação, Shorts\n\n");
  assertEquals(r.briefing!.etapa, "resumo");
  assert(r.message.includes("A Fit Mov vai ser uma loja de roupas fitness"));
  assert(r.message.includes("a logo enviada e 3 produtos listados."));
  assert(r.message.endsWith("Toque em Criar meu site e eu monto tudo aqui na sua frente."));
  const criar = r.actions[0];
  assertEquals(criar.type, "create_store");
  if (criar.type !== "create_store") throw new Error();
  assertEquals(criar.briefing.nomeDaLoja, "Fit Mov");
  assertEquals(criar.briefing.temLogo, true);
  assertEquals(criar.briefing.oferta, ["Legging cintura alta R$ 89", "Top de alta sustentação", "Shorts"]);
});

Deno.test("sem marca: estilo vem antes das cores e personalidade livre é ligada", async () => {
  let r = await passo(comecarLoja("loja de velas").briefing!, "Ainda não tenho");
  assertEquals(r.briefing!.etapa, "nome");
  assertEquals(r.briefing!.temLogo, false);
  r = await passo(r.briefing!, "Me sugere nomes");
  assertEquals(r.briefing!.etapa, "nome");
  assertEquals(r.actions.length, 3);
  r = await passo(r.briefing!, r.actions[0].label);
  assertEquals(r.briefing!.nomeDaLoja, "Casa Vela");
  assertEquals(r.briefing!.etapa, "publico");
  r = await passo(r.briefing!, "Ainda não sei");
  assertEquals(r.briefing!.publico, null);
  r = await passo(r.briefing!, "bem sofisticada");
  assertEquals(r.briefing!.estilo, "Elegante (bem sofisticada)");
  assertEquals(r.briefing!.etapa, "modelo");
  r = await passo(r.briefing!, "Escolhe por mim");
  assertEquals(r.briefing!.etapa, "cores");
});

Deno.test("mudar algo com marca oferece mudar a fonte", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("loja de velas").briefing!, marca: { tem: true, fonte: null }, etapa: "resumo" };
  const r = await passo(b, "Quero mudar algo");
  assertEquals(r.briefing!.etapa, "mudar");
  assert(r.actions.some((a) => a.label === "Mudar a fonte"));
  assert(r.actions.some((a) => a.label === "Mudar a marca"));
});

Deno.test("resumo + assunto fora do roteiro volta para o modelo; pedido de loja do ML não abre roteiro", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("loja de velas").briefing!, etapa: "resumo" };
  assertEquals(await continuarLoja("como conecto o mercado livre?", b, contar), null);
  assert(pedeLoja("quero criar uma loja"));
  assert(!pedeLoja("quero criar minha loja no mercado livre"));
});

Deno.test("pedeLoja só abre o roteiro para loja ou site novo", () => {
  for (const f of ["quero mudar o banner da minha loja", "quero ver minha loja", "quero colocar produtos na minha loja", "quero editar meu site", "quero publicar no meu site"])
    assert(!pedeLoja(f), f);
  for (const f of ["quero criar uma loja de roupas", "quero montar uma loja de velas", "quero abrir uma loja de doces", "quero ter uma loja", "quero um site para meu consultório"])
    assert(pedeLoja(f), f);
});

Deno.test("personalidade e resumo usam frases curtas sem listas", async () => {
  const base = { ...comecarLoja("loja de velas").briefing!, marca: { tem: false }, nomeDaLoja: "Luz", temLogo: false, publico: null, modeloRespondido: true, etapa: "estilo" as const };
  const r = await passo(base, "Elegante");
  assert(r.message.startsWith("Boa, sua marca será elegante."));
  const fim = await passo({ ...base, estilo: "Elegante (bem sofisticada, discreta)", cores: "Azul", diferencial: null, produtos: "proprios", etapa: "oferta" }, "Pular");
  assert(fim.message.includes("estilo elegante (bem sofisticada, discreta), cores azul"));
  assert(!fim.message.includes("\n-"));
});

Deno.test("nicho sem vender/meu/minha e diferencial por tipo", async () => {
  const { extrairNicho, novoBriefing, EXEMPLOS_DO_DIFERENCIAL } = await import("./roteiroDaLoja.ts");
  assertEquals(extrairNicho("Quero criar uma loja para vender meu e-book de receitas fit"), "e-book de receitas fit");
  assertEquals(extrairNicho("Quero criar um site para minha barbearia"), "barbearia");
  assertEquals(extrairNicho("Quero uma loja pra vender diamantes de Free Fire"), "diamantes de Free Fire");
  assertEquals(extrairNicho("me ajude a criar uma loja e comecar a vender"), "produtos variados");
  assertEquals(extrairNicho("quero vender fones de ouvido"), "fones de ouvido");
  assertEquals(novoBriefing("me ajude a criar uma loja e comecar a vender").termos, []);
  assertEquals(novoBriefing("Quero criar um site para minha barbearia").tipo, "servico");
  assertEquals(EXEMPLOS_DO_DIFERENCIAL.jogo, "a entrega rápida, o suporte, o preço");
});

Deno.test("pedido sem produto vira nicho geral e texto livre escolhe duas categorias reais", async () => {
  const inicial = comecarLoja("me ajude a criar uma loja e comecar a vender");
  assertEquals(inicial.briefing!.nicho, "produtos variados");
  const b: BriefingDaLoja = { ...inicial.briefing!, marca: { tem: false }, nomeDaLoja: "Som", temLogo: false, publico: null, estilo: "Minimalista", modeloRespondido: true, cores: "Azul", diferencial: null, etapa: "produtos" };
  let r = await passo(b, "Usar o catálogo da Velo");
  assertEquals(r.briefing!.etapa, "categorias");
  assert(r.actions.some((a) => a.label === "Fones de Ouvido"));
  r = await passo(r.briefing!, "fones e caixas");
  assertEquals(r.briefing!.categorias, ["Fones de Ouvido", "Caixas de Som"]);
  assertEquals(r.briefing!.nicho, "fones de ouvido");
  assertEquals(r.briefing!.noCatalogo, 19);
  assertEquals(r.actions[0].type, "store_products");
  r = (await continuarLoja("Escolhi estes produtos para a loja: Fone A, Fone B", r.briefing!, contar, catalogo, { ativa: true, ids: ["prod-1", "prod-2"] }))!;
  assertEquals(r.briefing!.etapa, "resumo");
  assert(!r.message.includes("preço"));
  assert(r.message.includes("os 2 que você escolheu"));
});

Deno.test("De tudo um pouco mantém nicho geral e falha de busca não pede produtos próprios", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("me ajude a criar uma loja").briefing!, marca: { tem: false }, nomeDaLoja: "Loja", temLogo: false, publico: null, estilo: "Minimalista", modeloRespondido: true, cores: "Azul", diferencial: null, etapa: "produtos" };
  let r = await passo(b, "Usar o catálogo da Velo");
  r = await passo(r.briefing!, "De tudo um pouco");
  assertEquals(r.briefing!.categorias, []);
  assertEquals(r.briefing!.nicho, "produtos variados");
  assertEquals(r.briefing!.noCatalogo, 49);
  const falha = await continuarLoja("Usar o catálogo da Velo", b, async () => 0, {
    listarCategorias: async () => { throw new Error("falha"); },
    contarProdutos: async () => 0,
    buscarProdutos: async () => [],
  });
  assert(falha);
  assert(falha.message.includes("Separo os produtos do catálogo na hora de criar a loja"));
  assert(!falha.message.includes("cadastra"));
  assertEquals(falha.briefing!.produtos, "catalogo");
});

Deno.test("serviço pergunta a oferta no lugar dos produtos; Pular dá lista vazia", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("Quero criar um site para minha barbearia").briefing!, marca: { tem: false }, nomeDaLoja: "Navalha", temLogo: false, publico: null, estilo: "Elegante", cores: "Preto e dourado", etapa: "diferencial" };
  let r = await passo(b, "Pular");
  assertEquals(r.briefing!.etapa, "oferta");
  assert(r.message.startsWith("Quais serviços você oferece? Um por linha."));
  assert(r.message.includes("Corte masculino"));
  assertEquals(r.actions.map((a) => a.label), ["Pular"]);
  r = await passo(r.briefing!, "Pular");
  assertEquals(r.briefing!.oferta, []);
  assertEquals(r.briefing!.etapa, "resumo");
  assert(r.message.includes("A Navalha vai ser uma loja de barbearia"));
});

Deno.test("só catálogo escolhe categoria, não pergunta preço nem oferta; mudar algo oferece nome, logo e lista", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("loja de velas").briefing!, marca: { tem: true, fonte: null }, nomeDaLoja: "Luz", temLogo: false, publico: null, estilo: "Elegante", modeloRespondido: true, cores: "Azul", diferencial: null, etapa: "produtos" };
  let r = await passo(b, "Usar o catálogo da Velo");
  assertEquals(r.briefing!.etapa, "categorias");
  assert(r.actions.some((a) => a.label === "Fones de Ouvido"));
  assertEquals(r.actions.at(-1)?.label, "De tudo um pouco");
  r = await passo(r.briefing!, "Fones de Ouvido");
  assertEquals(r.briefing!.categorias, ["Fones de Ouvido"]);
  assertEquals(r.briefing!.noCatalogo, 12);
  assert(r.message.includes("Separei produtos de Fones de Ouvido para a sua loja."));
  assert(!r.message.includes("preço"));
  assertEquals(r.actions[0].type, "store_products");
  r = (await continuarLoja("Escolhe por mim", r.briefing!, contar, catalogo, { ativa: true }))!;
  assertEquals(r.briefing!.etapa, "resumo");
  assertEquals(r.briefing!.oferta, []);
  const m = await passo(r.briefing!, "Quero mudar algo");
  for (const l of ["Mudar o nome", "Mudar a logo", "Mudar a lista de produtos"]) assert(m.actions.some((a) => a.label === l), l);
  const lista = await passo(m.briefing!, "Mudar os produtos");
  assertEquals(lista.actions[0].type, "store_products");
  const n = await passo(m.briefing!, "Mudar o nome");
  assertEquals(n.briefing!.etapa, "nome");
  const fim = await passo(n.briefing!, "Brilho");
  assertEquals(fim.briefing!.nomeDaLoja, "Brilho");
  assertEquals(fim.briefing!.etapa, "resumo");
});

Deno.test("três produtos marcados ficam na ordem e seguem no botão de criar", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("quero criar uma loja de produtos eletronicos").briefing!, marca: { tem: false }, nomeDaLoja: "Tech", temLogo: false, publico: null, estilo: "Minimalista", modeloRespondido: true, cores: "Azul", diferencial: null, etapa: "produtos" };
  let r = await passo(b, "Usar o catálogo da Velo");
  r = await passo(r.briefing!, "Fones de Ouvido");
  r = (await continuarLoja("Escolhi estes produtos para a loja: Fone B, Fone D, Fone A", r.briefing!, contar, catalogo, { ativa: true, ids: ["prod-2", "prod-4", "prod-1", "prod-2"] }))!;
  assertEquals(r.briefing!.produtosEscolhidos, ["prod-2", "prod-4", "prod-1"]);
  assert(r.message.includes("os 3 que você escolheu"));
  const criar = r.actions.find((a) => a.type === "create_store");
  assert(criar && criar.type === "create_store");
  assertEquals(criar.briefing.produtosEscolhidos, ["prod-2", "prod-4", "prod-1"]);
});

Deno.test("logo: texto livre repete o pedido; conversa antiga sem nome não quebra", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("loja de velas").briefing!, marca: { tem: true }, nomeDaLoja: "Luz", etapa: "logo" };
  assertEquals((await passo(b, "como assim?")).briefing!.etapa, "logo");
  assertEquals((await passo(b, "não tenho logo")).briefing!.temLogo, false);
  const { resumo } = await import("./roteiroDaLoja.ts");
  const velho = resumo({ ...comecarLoja("loja de velas").briefing!, marca: { tem: false }, estilo: "Elegante", cores: "Azul", produtos: "proprios" });
  assert(velho.message.includes("Sua loja de velas terá estilo"));
});

const ateEstilo = async (ideia: string) => {
  let r = comecarLoja(ideia);
  r = await passo(r.briefing!, "Ainda não tenho");
  r = await passo(r.briefing!, "Casa Som");
  r = await passo(r.briefing!, "Ainda não sei");
  return await passo(r.briefing!, "Ousada");
};

Deno.test("estilo da loja: fones recebe a pergunta depois da personalidade", async () => {
  const r = await ateEstilo("Quero uma loja de fones de ouvido");
  assertEquals(r.briefing!.etapa, "modelo");
  assert(r.message.includes("Qual estilo de loja combina mais com você?"));
  assertEquals(r.actions.map((a) => a.label), ["Variedades", "Leve", "Minimalista", "Escolhe por mim"]);
});

Deno.test("estilo da loja: Minimalista grava e Escolhe por mim não grava", async () => {
  const r = await ateEstilo("Quero uma loja de fones de ouvido");
  const m = await passo(r.briefing!, "Minimalista");
  assertEquals(m.briefing!.modeloDaLoja, "minimalista");
  assert(m.message.startsWith("Fechado: loja no estilo Minimalista."));
  assertEquals(m.briefing!.etapa, "cores");
  const p = await passo(r.briefing!, "Escolhe por mim");
  assertEquals(p.briefing!.modeloDaLoja, undefined);
  assert(p.message.startsWith("Deixo comigo: escolho o estilo pelo tipo de produto."));
  assertEquals(p.briefing!.etapa, "cores");
});

Deno.test("estilo da loja: loja de roupa não recebe a pergunta", async () => {
  const r = await ateEstilo("Quero criar uma loja de roupas femininas");
  assertEquals(r.briefing!.etapa, "cores");
});

Deno.test("estilo da loja: resumo mostra a linha e muda o estilo da loja volta para a etapa", async () => {
  const b: BriefingDaLoja = { ...comecarLoja("loja de fones de ouvido").briefing!, marca: { tem: false }, nomeDaLoja: "Som", temLogo: false, publico: null, estilo: "Elegante", modeloDaLoja: "leve", modeloRespondido: true, cores: "Azul", diferencial: null, produtos: "proprios", etapa: "oferta" };
  const fim = await passo(b, "Pular");
  assert(fim.message.includes("Estilo da loja: Leve."));
  const m = await passo(fim.briefing!, "muda o estilo da loja");
  assertEquals(m.briefing!.etapa, "modelo");
});

Deno.test("eletrônicos acha categorias parecidas e diferencial segue o tipo de loja", async () => {
  const { novoBriefing, exemploDoDiferencial } = await import("./roteiroDaLoja.ts");
  for (const frase of ["Quero uma loja de produtos eletronicos", "quero vender eletrônicos", "loja de eletronica"]) {
    const b = { ...novoBriefing(frase), etapa: "produtos" as const };
    const r = await continuarLoja("Usar o catálogo da Velo", b, async () => 0, catalogo);
    assert(r!.message.startsWith("Separei as categorias de eletrônicos do catálogo"), r!.message);
    assert(!r!.message.includes("Ainda não temos"));
    assertEquals(r!.actions.map((a) => "label" in a ? a.label : "").slice(0, 2), ["Fones de Ouvido", "Caixas de Som"]);
  }
  const ex = (nicho: string) => exemploDoDiferencial({ tipo: "fisico", nicho });
  assertEquals(ex("eletrônicos"), "a garantia, a curadoria, o atendimento");
  assert(ex("roupas femininas").includes("o tecido, o caimento"));
  for (const n of ["eletrônicos", "maquiagem", "decoração para casa", "agro"]) {
    assert(!ex(n).includes("tecido"), n);
    assert(!/frete|prazo|desconto|entrega|pre[çc]o/i.test(ex(n)), n);
  }
  assert(ex("maquiagem") !== ex("decoração para casa"));
});
