/*
  Sequência "vender no Mercado Livre" do Tilo (28/11/2026).

  Curta de propósito, três momentos:
    1. O que você quer vender? → botões com nichos (pula se a frase já diz o nicho).
    2. Vitrine com os produtos do nicho (a IA aparece procurando no catálogo).
    3. Produto escolhido → o Tilo monta o anúncio sozinho (AtlasAnuncioPronto)
       e só no "Publicar" entra o modal de pagamento, para quem não tem plano.

  Este arquivo é a versão do front, usada pelo modo demonstração
  (src/lib/atlasDemo.ts). O `atlas-chat` de verdade tem o espelho em
  supabase/functions/atlas-chat/vendaNoMl.ts: mudou a regra aqui, muda lá.
  Os nichos são os mesmos de `_shared/atlas-beginner-guide.ts` (VALIDATED_NICHES).
*/

import type { AtlasAction, NichoDaVitrine } from "@/contexts/AtlasChatContext";

export type NichoDeVenda = NichoDaVitrine & { aliases: string[] };

export const NICHOS_DE_VENDA: NichoDeVenda[] = [
  { id: "roupas", label: "Roupas", aliases: ["roupa", "roupas", "moda", "vestuario"], catalogTerms: ["moda", "roupa", "vestuario", "camiseta", "blusa", "calca", "short"] },
  { id: "calcados", label: "Calçados", aliases: ["calcado", "calcados", "sapato", "tenis", "sandalia"], catalogTerms: ["calcado", "sapato", "tenis", "sandalia", "chinelo"] },
  { id: "acessorios", label: "Acessórios", aliases: ["acessorio", "acessorios", "bolsa", "carteira", "relogio"], catalogTerms: ["acessorio", "bolsa", "carteira", "relogio", "oculos"] },
  { id: "pets", label: "Pets", aliases: ["pet", "pets", "cachorro", "gato", "animal"], catalogTerms: ["pet", "cachorro", "gato", "animal", "coleira", "brinquedo pet"] },
  { id: "bebes", label: "Bebês", aliases: ["bebe", "bebes", "infantil", "crianca"], catalogTerms: ["bebe", "infantil", "crianca", "maternidade", "brinquedo"] },
  { id: "cama-mesa-banho", label: "Cama, mesa e banho", aliases: ["cama mesa banho", "toalha", "lencol"], catalogTerms: ["cama", "mesa", "banho", "toalha", "lencol", "cozinha"] },
  { id: "perfumaria", label: "Perfumaria", aliases: ["perfumaria", "perfume", "fragrancia"], catalogTerms: ["perfume", "perfumaria", "fragrancia", "aroma"] },
  { id: "beleza-cosmeticos", label: "Beleza e cosméticos", aliases: ["beleza", "cosmetico", "cosmeticos", "maquiagem", "skincare"], catalogTerms: ["beleza", "cosmetico", "maquiagem", "skincare", "cuidados pessoais", "cabelo"] },
  { id: "decoracao", label: "Decoração", aliases: ["decoracao", "decorar"], catalogTerms: ["decoracao", "casa", "jardim", "organizador", "luminaria"] },
  { id: "eletronicos-acessorios", label: "Eletrônicos e acessórios", aliases: ["eletronico", "eletronicos", "gadget", "celular", "fone", "carregador", "bluetooth"], catalogTerms: ["eletronico", "gadget", "celular", "fone", "carregador", "usb", "bluetooth"] },
  { id: "esportivos", label: "Artigos esportivos", aliases: ["esporte", "esportivo", "esportivos", "fitness", "academia"], catalogTerms: ["esporte", "fitness", "academia", "treino", "yoga"] },
  { id: "ferramentas", label: "Ferramentas", aliases: ["ferramenta", "ferramentas", "parafusadeira", "furadeira"], catalogTerms: ["ferramenta", "parafusadeira", "furadeira", "chave", "reparo"] },
  { id: "utilidades-domesticas", label: "Utilidades domésticas", aliases: ["utilidades", "utilidades domesticas", "cozinha", "organizacao"], catalogTerms: ["utilidade", "cozinha", "organizador", "limpeza", "casa", "domestico"] },
  { id: "camping", label: "Camping", aliases: ["camping", "acampamento", "trilha", "outdoor"], catalogTerms: ["camping", "acampamento", "trilha", "lanterna", "barraca"] },
  { id: "jardinagem", label: "Jardinagem", aliases: ["jardinagem", "jardim", "plantas", "horta"], catalogTerms: ["jardinagem", "jardim", "plantas", "horta", "vaso"] },
];

/** Nichos dos botões do passo 1 no modo demo (os de mais estoque no catálogo em 28/11/2026). */
export const NICHOS_EM_DESTAQUE = ["eletronicos-acessorios", "utilidades-domesticas", "decoracao", "beleza-cosmeticos", "bebes"];

/**
 * Abaixo disso a vitrine do nicho completa com produtos gerais
 * (useProdutosRecomendados: 2 × 8 cards), então o Tilo avisa em vez de
 * prometer "produtos de Pets" e mostrar lanterna e panela.
 */
export const MINIMO_DO_NICHO = 16;

/** Texto fixo da pergunta do passo 1: é por ele que a resposta seguinte é reconhecida. */
export const PERGUNTA_DO_NICHO = "O que você quer vender?";

const normalizar = (texto: string) =>
  texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

// Palavras que aparecem em quase todo pedido ("acessórios para pet"): valem
// pouco, para o nicho de verdade ganhar quando ele também aparece.
const GENERICAS = new Set(["acessorio", "acessorios", "casa"]);

/** Nicho citado na frase, pelas palavras (inteiras) do rótulo, apelidos e termos. */
export const acharNicho = (texto: string): NichoDeVenda | null => {
  const t = ` ${normalizar(texto).replace(/[^a-z0-9]+/g, " ")} `;
  let melhor: { nicho: NichoDeVenda; pontos: number } | null = null;
  for (const nicho of NICHOS_DE_VENDA) {
    let pontos = 0;
    for (const termo of [nicho.label, ...nicho.aliases, ...nicho.catalogTerms]) {
      const limpo = normalizar(termo).replace(/[^a-z0-9]+/g, " ").trim();
      if (limpo && t.includes(` ${limpo} `)) pontos += GENERICAS.has(limpo) ? 1 : Math.max(2, limpo.length / 4);
    }
    if (pontos > 0 && (!melhor || pontos > melhor.pontos)) melhor = { nicho, pontos };
  }
  return melhor?.nicho ?? null;
};

/**
 * A pessoa quer vender no ML ou achar produto para vender.
 * Fica de fora: conectar a conta (FAQ), criar loja e perguntas sobre pedidos.
 */
export const querCriarLoja = (texto: string) => {
  const t = normalizar(texto);
  return /\b(loja|site|e-?commerce)\b/.test(t) && !/mercado ?livre|\bml\b/.test(t);
};

export const querVenderNoMl = (texto: string) => {
  const t = normalizar(texto);
  if (/\b(conectar|conecto|desconectar|integrar|vincular)\b/.test(t)) return false;
  if (querCriarLoja(texto)) return false;
  return (
    /\b(vender|anunciar|publicar|comecar)\b[^.?!]{0,40}\b(mercado ?livre|ml)\b/.test(t) ||
    /\b(achar|encontrar|buscar|procurar|escolher)\b[^.?!]{0,30}\bprodutos?\b/.test(t) ||
    /\bprodutos?\b[^.?!]{0,40}\bsem (ter )?estoque\b/.test(t) ||
    /\bvender outro tipo de produto\b/.test(t)
  );
};

export const querSurpresa = (texto: string) => /surpreend|tanto faz|voce escolhe|escolhe (voce|pra mim|por mim)|nao sei/.test(normalizar(texto));

const respostaRapida = (label: string, message: string): AtlasAction => ({ type: "quick_reply", label, message });

const vocativo = (nome?: string | null) => (nome ? `, ${nome}` : "");

/** Passo 1: o que vender. `rotulos` = nichos com estoque, na ordem de quem sai mais. */
export const perguntarNicho = (rotulos: string[], nome?: string | null, abertura?: string) => ({
  message:
    `${abertura ?? `Bora vender no Mercado Livre${vocativo(nome)}! 🚀`}\n\n` +
    `**${PERGUNTA_DO_NICHO}** Me conta do seu jeito${
      rotulos.length > 0 ? ` (hoje o que mais tem no catálogo: ${rotulos.slice(0, 3).map((r) => r.toLowerCase()).join(", ")})` : ""
    }. Se ainda não sabe, é só dizer que eu escolho pra você. Eu acho o produto, monto o anúncio e você só confere.`,
  actions: [
    ...rotulos.slice(0, 5).map((rotulo) => respostaRapida(rotulo, `Quero vender ${rotulo} no Mercado Livre`)),
    respostaRapida("Me surpreenda", "Me surpreenda com um produto"),
  ],
});

/** Passo 2: vitrine. Sem nicho, a vitrine usa o perfil respondido no cadastro. */
export const mostrarVitrine = (nicho: NichoDaVitrine | null, nome?: string | null, poucosNoNicho = false) => ({
  message: nicho && poucosNoNicho
    ? `Vou ser sincero${vocativo(nome)}: hoje tenho **pouca coisa de ${nicho.label}** no catálogo. Separei o que tem e completei com o que mais está vendendo.\n\nToca no que te agradar e eu monto o anúncio. 👇`
    : nicho
    ? `Boa${vocativo(nome)}! Separei produtos de **${nicho.label}** com estoque e boa margem pra vender no Mercado Livre.\n\nToca no que te agradar e eu monto o anúncio. 👇`
    : `Deixa comigo${vocativo(nome)}! Separei os produtos que mais combinam com o seu perfil, todos com estoque e boa margem.\n\nToca no que te agradar e eu monto o anúncio. 👇`,
  actions: [
    {
      type: "open_showcase",
      label: "Escolher meu produto",
      ...(nicho ? { niche: { id: nicho.id, label: nicho.label, catalogTerms: nicho.catalogTerms } } : {}),
    },
    respostaRapida("Outro tipo de produto", "Quero vender outro tipo de produto"),
  ] as AtlasAction[],
});

/** Passo 3: produto escolhido. O card `ml_listing` faz o resto (e mostra a IA trabalhando). */
export const montarAnuncio = (produto: { id: string; nome: string }, nome?: string | null) => ({
  message: `Ótima escolha${vocativo(nome)}! Vou montar o anúncio de **${produto.nome}** agora: título, preço e descrição. Acompanha aqui embaixo.`,
  actions: [{ type: "ml_listing", label: "Publicar no Mercado Livre", product_id: produto.id }] as AtlasAction[],
});
