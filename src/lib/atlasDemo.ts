/*
  Modo demonstração do Tilo — SÓ para ver a conversa na máquina de quem
  desenvolve, enquanto o Supabase de verdade fica com a Lovable.

  Liga com `VITE_ATLAS_DEMO=1` no `.env.local` (arquivo que não vai para o git)
  e só em `npm run dev`. No build de produção `import.meta.env.DEV` é false,
  então a regra "nunca dados mockados na interface" continua valendo no ar.
  O preview da Lovable não tem essa variável, então também fica de fora.

  A conversa vive só na memória da aba. A única coisa real é a consulta ao
  catálogo, para avisar quando o nicho não tem produto.

  Roteiro (o mesmo que o `atlas-chat` de verdade deve seguir, ver
  src/lib/briefingDaLoja.ts): que loja e do quê → já tem marca? → (com marca:
  cores → fonte) → pra quem é → personalidade → (sem marca: cores) →
  diferencial → produtos próprios ou do catálogo → resumo com "Criar meu site".
*/

import type { AtlasAction } from "@/contexts/AtlasChatContext";
import { PERSONALIDADES, dadosDaPersonalidade, fraseDoDiferencial, personalidadeDe } from "@/lib/personalidadeDaMarca";
import {
  ESTILOS,
  ESTILO_PADRAO,
  CORES_ESCOLHIDAS_POR_MIM,
  EXEMPLOS_DO_DIFERENCIAL,
  FRASE_CORES_POR_MIM,
  NICHO_GERAL,
  PALETAS,
  ROTULO_DO_TIPO,
  produtosParaALoja,
  descreverProdutos,
  nomeDaFonte,
  novoBriefing,
  temMarca,
  tipoUsaCatalogo,
  type BriefingDaLoja,
  type TipoDeLoja,
} from "@/lib/briefingDaLoja";

import { supabase } from "@/integrations/supabase/client";
import {
  MINIMO_DO_NICHO,
  NICHOS_DE_VENDA,
  NICHOS_EM_DESTAQUE,
  type NichoDeVenda,
  PERGUNTA_DO_NICHO,
  acharNicho,
  montarAnuncio,
  mostrarVitrine,
  perguntarNicho,
  querSurpresa,
  querVenderNoMl,
} from "@/lib/vendaNoMl";

export { detectarTipoDeLoja } from "@/lib/briefingDaLoja";

export const atlasEmModoDemo = () =>
  import.meta.env.DEV && String(import.meta.env.VITE_ATLAS_DEMO ?? "").trim() === "1";

export type RespostaDemo = { message: string; actions: AtlasAction[]; briefing: BriefingDaLoja | null };
type Historico = { role: string; content: string; product_data?: { briefing?: BriefingDaLoja | null } | null }[];

/** O que a loja de cada tipo já traz pronto (aparece na 1ª resposta). */
const PRONTO_NO_TIPO: Record<TipoDeLoja, string[]> = {
  fisico: ["Vitrine com categorias, fotos grandes e preço em destaque", "Frete calculado pelo CEP", "Checkout com Pix e cartão"],
  infoproduto: ["Página de vendas com o que a pessoa recebe", "Entrega digital: pagou, recebe o link no e-mail", "Checkout só com nome e e-mail"],
  curso: ["Página do curso com módulos e uma aula de amostra", "Área do aluno liberada depois do pagamento", "Pagamento único ou assinatura"],
  jogo: ["Vitrine por jogo e pacotes por quantidade", "Campos de nick, ID e servidor no checkout", "Pix e cartão, sem frete"],
  servico: ["Catálogo de serviços com preço e duração", "Fotos de trabalhos feitos", "Agendamento de horário no checkout"],
};

const AVISO_DO_TIPO: Partial<Record<TipoDeLoja, string>> = {
  jogo: "Antes de publicar, confira as regras de cada jogo: alguns proíbem a venda de contas ou itens fora da loja oficial.",
};

const RODAPE = "\n\n_Resposta de demonstração: o Tilo de verdade ainda não está ligado nesta máquina._";

const respostas = (itens: string[]): AtlasAction[] =>
  itens.map((label) => ({ type: "quick_reply", label, message: label }));

const ultimoBriefing = (historico: Historico): BriefingDaLoja | null => {
  for (let i = historico.length - 1; i >= 0; i -= 1) {
    const m = historico[i];
    if (m.role !== "assistant") continue;
    return m.product_data?.briefing ?? null;
  }
  return null;
};

const escolheuPorMim = (texto: string) => /escolhe|tanto faz|voc[êe] decide|pode escolher|sei l[áa]/i.test(texto);

/* ----- Perguntas ----- */

const perguntarMarca = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}🏷️ **Primeiro: você já tem uma marca?**\n` +
    "Marca é o nome, a logo e as cores que as pessoas já reconhecem. Se você já tem, eu uso tudo na loja. " +
    "Se ainda não tem, sem problema: a gente cria junto agora.\n\n" +
    "Me conta do seu jeito.",
  actions: respostas(["Já tenho uma marca", "Ainda não tenho"]),
  briefing: { ...b, etapa: "marca" },
});

const perguntarPublico = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}👥 **Pra quem você quer vender?**\n` +
    "Me conta em uma frase quem é o seu cliente: a idade, o dia a dia, o que essa pessoa gosta. " +
    "Assim eu escrevo a loja falando direto com ela.\n\n" +
    '*Exemplo: "mulheres de 25 a 40 que treinam cedo e querem conforto sem perder o estilo".*',
  actions: respostas(["Ainda não sei"]),
  briefing: { ...b, etapa: "publico" },
});

/** A pergunta do "estilo" virou a personalidade da marca: é ela que faz a loja não sair igual às outras. */
const perguntarEstilo = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}Agora a parte que faz a sua loja **não ficar igual às outras** de ${b.nicho}.\n\n` +
    "**Se a sua marca fosse uma pessoa, como ela seria?**\n\n" +
    PERSONALIDADES.map((p) => `- ${p.emoji} **${p.rotulo}:** ${p.descricao}`).join("\n") +
    "\n\nIsso muda o jeito que a loja escreve, as letras dos títulos e o clima das fotos.",
  actions: respostas([...ESTILOS, "Escolhe por mim"]),
  briefing: { ...b, etapa: "estilo" },
});

const perguntarDiferencial = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}⭐ **Agora a pergunta mais importante: por que alguém compraria de você e não de outra loja de ${b.nicho}?**\n` +
    `Pode ser ${EXEMPLOS_DO_DIFERENCIAL[b.tipo]}, a sua história… Escreve do seu jeito que eu coloco na loja com as suas palavras.`,
  actions: respostas(["Pular"]),
  briefing: { ...b, etapa: "diferencial" },
});

const perguntarCores = (b: BriefingDaLoja, abertura = ""): RespostaDemo =>
  b.marca?.tem
    ? {
        message:
          `${abertura}🎨 **Quais são as cores da sua marca?**\n` +
          'Se souber o código exato (ex.: #1E3A8A), use o botão "Escolher minha cor". Se não, escreve do seu jeito, tipo "azul-marinho e creme".',
        actions: respostas(["Não sei as cores", "Escolhe por mim"]),
        briefing: { ...b, etapa: "cores" },
      }
    : {
        message: `${abertura}🎨 **Quais cores combinam com uma marca ${(() => {
          const id = personalidadeDe(b.estilo);
          return id ? dadosDaPersonalidade(id).rotulo.toLowerCase() : "como a sua";
        })()}?**\nMe diz do seu jeito (ex.: "verde-escuro e creme") ou, se preferir, eu escolho por você.`,
        actions: respostas([...PALETAS, "Escolhe por mim"]),
        briefing: { ...b, etapa: "cores" },
      };

const perguntarFonte = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}🔤 **E a fonte da sua marca?** (fonte é o tipo de letra)\n` +
    "Se souber o nome, escreve aqui (ex.: Montserrat, Poppins). Se não souber, relaxa: eu escolho uma que combine.",
  actions: respostas(["Não sei a fonte"]),
  briefing: { ...b, etapa: "fonte" },
});

const perguntarProdutos = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}📦 **Última pergunta! Você vai vender produtos seus ou quer usar o catálogo da Velo?**\n` +
    "No catálogo, os produtos vêm de fornecedores brasileiros e você não precisa ter nada em estoque.",
  actions: respostas(["Meus próprios produtos", "Usar o catálogo da Velo", "Os dois"]),
  briefing: { ...b, etapa: "produtos" },
});

const resumo = (b: BriefingDaLoja, abertura = "✅ Prontinho!"): RespostaDemo => {
  const final: BriefingDaLoja = { ...b, etapa: "resumo", revisando: false };
  const aviso = AVISO_DO_TIPO[b.tipo];
  return {
    message: [
      `${abertura} Olha como ficou a sua loja:`,
      [
        `- **Loja de:** ${b.nicho}`,
        `- **Tipo:** ${ROTULO_DO_TIPO[b.tipo]}`,
        `- **Marca:** ${b.marca?.tem ? `a sua (logo, cores${b.marca.fonte ? ` e fonte ${b.marca.fonte}` : ""})` : "criada agora"}`,
        b.publico ? `- **Pra quem:** ${b.publico}` : "",
        `- **Personalidade:** ${b.estilo}${(() => {
          const p = personalidadeDe(b.estilo);
          // "Elegante (bem sofisticada)" já traz as palavras da pessoa: não repete a descrição.
          return p && !b.estilo?.includes("(") ? ` (${dadosDaPersonalidade(p).descricao})` : "";
        })()}`,
        `- **Cores:** ${b.cores}`,
        b.diferencial ? `- **Diferencial:** ${b.diferencial}` : "",
        `- **Produtos:** ${descreverProdutos(b)}`,
      ]
        .filter(Boolean)
        .join("\n"),
      aviso ? `> ${aviso}` : "",
      b.marca?.tem
        ? "Gostou? Clica em **Criar meu site** e eu monto tudo aqui na sua frente, passo a passo. Só vou te pedir o nome e **a logo da sua marca**.\n\nQuer trocar alguma coisa antes? É só me dizer o quê."
        : "Gostou? Clica em **Criar meu site** e eu monto tudo aqui na sua frente, passo a passo. Só vou te pedir o nome da loja e a logo, se você tiver.\n\nQuer trocar alguma coisa antes? É só me dizer o quê.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    actions: [
      { type: "create_store", label: "Criar meu site", briefing: final },
      { type: "quick_reply", label: "Quero mudar algo", message: "Quero mudar algo" },
    ],
    briefing: final,
  };
};

/**
 * Depois de cada resposta: a próxima pergunta que falta (ou o resumo, se
 * estava revisando). Marca → (com marca: cores → fonte) → pra quem →
 * personalidade → (sem marca: cores) → diferencial → produtos.
 */
const depoisDe = async (b: BriefingDaLoja, abertura = ""): Promise<RespostaDemo> => {
  if (b.revisando) return resumo(b, "✅ Prontinho, mudei!");
  if (!b.marca) return perguntarMarca(b, abertura);
  if (b.marca.tem && !b.cores) return perguntarCores(b, abertura);
  if (b.marca.tem && b.marca.fonte === undefined) return perguntarFonte(b, abertura);
  if (b.publico === undefined) return perguntarPublico(b, abertura);
  if (!b.estilo) return perguntarEstilo(b, abertura);
  if (!b.cores) return perguntarCores(b, abertura);
  if (b.diferencial === undefined) return perguntarDiferencial(b, abertura);
  if (!b.produtos) {
    if (tipoUsaCatalogo(b.tipo)) return perguntarProdutos(b, abertura);
    return resumo(
      { ...b, produtos: "proprios" },
      `${abertura}Como é uma loja de ${ROTULO_DO_TIPO[b.tipo]}, o que você vende é seu: o catálogo da Velo tem só produtos físicos.\n\n✅ Prontinho!`,
    );
  }
  return resumo(b);
};

const lojaNova = (): RespostaDemo => ({
  message: "Bora! **Que loja você quer criar, e do quê?**\nEscreve do seu jeito, tipo: \"loja de roupa fitness\" ou \"catálogo dos serviços do meu consultório\".",
  actions: [
    { type: "quick_reply", label: "Produtos físicos", message: "Quero uma loja de produtos para casa" },
    { type: "quick_reply", label: "Cursos", message: "Quero vender meus cursos online" },
    { type: "quick_reply", label: "Serviços", message: "Quero um catálogo dos serviços do meu consultório" },
    { type: "quick_reply", label: "Itens de jogos", message: "Quero uma loja de itens de jogos online" },
    { type: "quick_reply", label: "Infoprodutos", message: "Quero vender e-books e planilhas" },
  ],
  briefing: null,
});

/**
 * Resposta simulada. `historico` é a conversa até aqui (sem a mensagem nova);
 * a etapa vem do briefing da última resposta do Tilo.
 */
export async function respostaDemoDoAtlas(
  mensagem: string,
  historico: Historico,
  produto?: { id: string; nome: string } | null,
): Promise<RespostaDemo> {
  const r = (await responderVenda(mensagem, historico, produto)) ?? (await responder(mensagem, historico));
  return { ...r, message: r.message + RODAPE };
}

/** Quantos produtos com estoque o nicho tem (a mesma busca da vitrine). -1 = não deu para saber. */
async function contarNoNicho(nicho: NichoDeVenda): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("catalog_products")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .eq("is_blocked", false)
      .gt("stock_quantity", 0)
      .or(nicho.catalogTerms.map((t) => `category.ilike.%${t}%,title.ilike.%${t}%`).join(","));
    return error ? -1 : count ?? 0;
  } catch {
    return -1;
  }
}

async function vitrineDoNicho(nicho: NichoDeVenda): Promise<RespostaDemo> {
  const quantos = await contarNoNicho(nicho);
  return { ...mostrarVitrine(nicho, null, quantos >= 0 && quantos < MINIMO_DO_NICHO), briefing: null };
}

/*
  Sequência "vender no Mercado Livre" (src/lib/vendaNoMl.ts). Vem antes do
  roteiro de loja: "quero vender no mercado livre" caía nele e o Tilo respondia
  "vamos criar a sua loja de no mercado livre".
*/
async function responderVenda(
  mensagem: string,
  historico: Historico,
  produto?: { id: string; nome: string } | null,
): Promise<RespostaDemo | null> {
  if (produto?.id) return { ...montarAnuncio(produto), briefing: null };
  if (ultimoBriefing(historico)) return null;

  const texto = mensagem.trim();
  const ultimaDoAtlas = [...historico].reverse().find((m) => m.role === "assistant")?.content ?? "";
  const destaques = NICHOS_EM_DESTAQUE.map((id) => NICHOS_DE_VENDA.find((n) => n.id === id)?.label ?? "").filter(Boolean);

  if (ultimaDoAtlas.includes(PERGUNTA_DO_NICHO)) {
    if (querSurpresa(texto)) return { ...mostrarVitrine(null), briefing: null };
    const nicho = acharNicho(texto);
    if (nicho) return vitrineDoNicho(nicho);
    return { ...perguntarNicho(destaques, null, "Ainda não tenho esse tipo de produto no catálogo. 😕"), briefing: null };
  }

  if (!querVenderNoMl(texto)) return null;
  const nicho = acharNicho(texto);
  return nicho ? vitrineDoNicho(nicho) : { ...perguntarNicho(destaques), briefing: null };
}

async function responder(mensagem: string, historico: Historico): Promise<RespostaDemo> {
  const texto = mensagem.trim();
  const b = ultimoBriefing(historico);

  if (/come[çc]ar outra loja|trocar o tipo de loja|outra loja/i.test(texto)) return lojaNova();

  // Sem briefing: esta mensagem diz que loja a pessoa quer.
  if (!b) {
    const novo = novoBriefing(texto);
    const pronto = PRONTO_NO_TIPO[novo.tipo].map((i) => `- ${i}`).join("\n");
    return perguntarMarca(
      novo,
      `Que demais, vamos criar a sua loja de **${novo.nicho}**! 🎉 Ela já vem pronta com:\n\n${pronto}\n\n` +
        "Agora vou te fazer umas perguntas rápidas pra loja ficar com a sua cara.\n\n",
    );
  }

  if (/^quero mudar algo/i.test(texto) || b.etapa === "mudar") {
    if (/marca/i.test(texto)) return perguntarMarca({ ...b, marca: undefined, cores: undefined, estilo: undefined }, "Tranquilo! ");
    if (/estilo|personalidade/i.test(texto)) return perguntarEstilo({ ...b, revisando: true }, "Tranquilo! ");
    if (/p[úu]blico|cliente|pra quem/i.test(texto)) return perguntarPublico({ ...b, revisando: true }, "Tranquilo! ");
    if (/diferencial/i.test(texto)) return perguntarDiferencial({ ...b, revisando: true }, "Tranquilo! ");
    if (/fonte/i.test(texto) && b.marca?.tem) return perguntarFonte({ ...b, revisando: true }, "Tranquilo! ");
    if (/cor/i.test(texto)) return perguntarCores({ ...b, revisando: true }, "Tranquilo! ");
    if (/produto/i.test(texto) && tipoUsaCatalogo(b.tipo)) return perguntarProdutos({ ...b, revisando: true });
    return {
      message: "Claro! O que você quer mudar?",
      actions: respostas([
        "Mudar a marca",
        "Mudar a personalidade",
        "Mudar o público",
        "Mudar as cores",
        "Mudar o diferencial",
        ...(b.marca?.tem ? ["Mudar a fonte"] : []),
        ...(tipoUsaCatalogo(b.tipo) ? ["Mudar os produtos"] : []),
        "Começar outra loja",
      ]),
      briefing: { ...b, etapa: "mudar" },
    };
  }

  if (b.etapa === "marca") {
    const tem = temMarca(texto);
    if (tem === null)
      return { ...perguntarMarca(b), message: "Não entendi direitinho. **Você já tem uma marca** (nome, logo, cores) **ou vamos criar uma agora?**" };
    // Recomeça o visual: as perguntas mudam conforme a resposta.
    const base: BriefingDaLoja = { ...b, marca: { tem }, cores: undefined, revisando: false };
    return depoisDe(base, tem ? "Show! Então a loja vai ficar com a **cara da sua marca**.\n\n" : "Tranquilo! A gente cria a sua marca juntos agora.\n\n");
  }

  if (b.etapa === "publico") {
    const publico = /n[ãa]o sei|pular|tanto faz|qualquer|todo mundo/i.test(texto) ? null : texto.replace(/\s+/g, " ").slice(0, 160);
    return depoisDe(
      { ...b, publico },
      publico ? "Perfeito, anotei! A loja vai conversar direto com essa pessoa.\n\n" : `Sem problema! A loja vai falar com quem gosta de ${b.nicho}.\n\n`,
    );
  }

  if (b.etapa === "estilo") {
    if (escolheuPorMim(texto)) {
      const estilo = ESTILO_PADRAO[b.tipo].estilo;
      return depoisDe({ ...b, estilo }, `Deixa comigo! Escolhi **${estilo}** pra você.\n\n`);
    }
    const id = personalidadeDe(texto);
    // Texto livre sem pista: pergunta qual chega mais perto, para a loja não sair genérica.
    if (!id) return { ...perguntarEstilo(b), message: `Entendi! Pra eu acertar o tom: **qual dessas chega mais perto da sua marca?**\n\n${PERSONALIDADES.map((p) => `- ${p.emoji} **${p.rotulo}:** ${p.descricao}`).join("\n")}` };
    const p = dadosDaPersonalidade(id);
    const estilo = PERSONALIDADES.some((x) => x.rotulo === texto.trim()) ? p.rotulo : `${p.rotulo} (${texto.slice(0, 60)})`;
    return depoisDe({ ...b, estilo }, `Boa escolha! Uma marca **${p.rotulo.toLowerCase()}**: ${p.descricao}.\n\n`);
  }

  if (b.etapa === "diferencial") {
    const diferencial = /^(pular|n[ãa]o sei|n[ãa]o tenho|nenhum)/i.test(texto) ? null : fraseDoDiferencial(texto);
    return depoisDe({ ...b, diferencial }, diferencial ? "Amei! Isso vai pra loja do jeitinho que você falou.\n\n" : "Sem problema, seguimos!\n\n");
  }

  if (b.etapa === "fonte") {
    const fonte = nomeDaFonte(texto);
    return depoisDe(
      { ...b, marca: { tem: true, fonte } },
      fonte ? `Fonte **${fonte}** anotada.\n\n` : "Tranquilo, eu escolho uma letra que combine com a sua marca.\n\n",
    );
  }

  if (b.etapa === "cores") {
    // Do seletor de cor vem "Minhas cores: azul-marinho (#1E3A8A) e creme (#F5F0E6)".
    if (escolheuPorMim(texto)) return depoisDe({ ...b, cores: CORES_ESCOLHIDAS_POR_MIM }, `${FRASE_CORES_POR_MIM}\n\n`);
    const naoSabe = /n[ãa]o sei/i.test(texto);
    const cores = naoSabe ? ESTILO_PADRAO[b.tipo].cores : texto.replace(/^minhas cores:\s*/i, "").slice(0, 120);
    return depoisDe({ ...b, cores }, `Ótima escolha: **${cores}**.\n\n`);
  }

  if (b.etapa === "produtos") {
    const querCatalogo = /cat[áa]logo|velo|os dois|ambos|tamb[ée]m/i.test(texto);
    if (!querCatalogo) return depoisDe({ ...b, produtos: "proprios", noCatalogo: null });

    let achados = 0;
    try {
      achados = (await produtosParaALoja(b, 8)).length;
    } catch {
      achados = -1;
    }
    const origem = /os dois|ambos|tamb[ée]m/i.test(texto) ? "ambos" : "catalogo";
    if (achados === 0) {
      return resumo(
        { ...b, produtos: "proprios", noCatalogo: 0 },
        `Hoje o catálogo da Velo **não tem produtos de ${b.nicho}**. Mas tudo bem: você cadastra os seus na loja e eu deixo tudo pronto pra isso.\n\n✅ Prontinho!`,
      );
    }
    const abertura =
      achados > 0
        ? b.nicho === NICHO_GERAL
          ? "Separo os mais vendidos do catálogo da Velo na hora de criar.\n\n✅ Prontinho!"
          : `Achei produtos de **${b.nicho}** no catálogo. Separo os melhores na hora de criar.\n\n✅ Prontinho!`
        : "✅ Prontinho!";
    return resumo({ ...b, produtos: origem, noCatalogo: achados > 0 ? achados : null }, abertura);
  }

  // Resumo já mostrado e a pessoa escreveu outra coisa.
  return resumo(b, "Anotado.");
}
