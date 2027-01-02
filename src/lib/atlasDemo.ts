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
  src/lib/briefingDaLoja.ts): que loja e do quê → já tem marca? → nome →
  (com marca: logo → cores → fonte) → pra quem é → personalidade → (sem marca:
  cores) → diferencial → produtos próprios ou do catálogo → lista de produtos
  ou serviços → resumo com "Criar meu site" (o botão já começa a construção).
*/

import type { AtlasAction } from "@/contexts/AtlasChatContext";
import { PERSONALIDADES, dadosDaPersonalidade, fraseDoDiferencial, personalidadeDe } from "@/lib/personalidadeDaMarca";
import {
  ESTILOS,
  FRASE_MODELO_POR_MIM,
  PERGUNTA_DO_MODELO,
  ROTULO_DO_MODELO,
  lerModeloDaLoja,
  linhaDoModelo,
  perguntaModeloDaLoja,
  ESTILO_PADRAO,
  CORES_ESCOLHIDAS_POR_MIM,
  EXEMPLOS_DO_DIFERENCIAL,
  FRASE_CORES_POR_MIM,
  NICHO_GERAL,
  PALETAS,
  ROTULO_DO_TIPO,
  produtosParaALoja,
  listarCategoriasDoCatalogo,
  contarProdutosDoCatalogo,
  MAXIMO_DE_PRODUTOS_ESCOLHIDOS,
  categoriasQueBatem,
  descreverProdutos,
  exemploDeProdutos,
  termosDoNicho,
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
  querCriarLoja,
} from "@/lib/vendaNoMl";

export { detectarTipoDeLoja } from "@/lib/briefingDaLoja";

export const atlasEmModoDemo = () =>
  import.meta.env.DEV && String(import.meta.env.VITE_ATLAS_DEMO ?? "").trim() === "1";

export type RespostaDemo = { message: string; actions: AtlasAction[]; briefing: BriefingDaLoja | null };
type Historico = { role: string; content: string; product_data?: { actions?: AtlasAction[]; briefing?: BriefingDaLoja | null } | null }[];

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

/* ----- Nome, logo e oferta (mesmas regras de supabase/functions/atlas-chat/roteiroDaLoja.ts) ----- */

const nomeDaOferta = (t: TipoDeLoja) => (t === "servico" ? "serviços" : t === "curso" ? "cursos" : "produtos");
const pedeSugestaoDeNome = (t: string) => /me ajuda|sugere|sugest|sugir|n[ãa]o sei|n[ãa]o pensei|escolhe|tanto faz/i.test(t);
export function limparNomeDaLoja(t: string): string {
  return t.replace(/\s+/g, " ").trim()
    .replace(/^(?:o\s+)?(?:nome\s+(?:da\s+(?:minha\s+)?(?:marca|loja)\s+)?(?:[ée]|ser[áa])|(?:ela|a\s+loja|a\s+marca|minha\s+marca|minha\s+loja)\s+(?:se\s+chama|[ée])|se\s+chama|chama)\s*:?\s*/i, "")
    .replace(/["“”'‘’«»]/g, "").replace(/[.!]+$/, "").trim().slice(0, 60).trim();
}
export function sugerirNomes(b: Pick<BriefingDaLoja, "nicho" | "termos">): string[] {
  const base = b.termos[0] ?? termosDoNicho(b.nicho)[0];
  const p = base ? base[0].toUpperCase() + base.slice(1) : "Bela";
  return [`Casa ${p}`, `${p} & Cia`, `Ponto ${p}`];
}
const respondeuLogo = (t: string): boolean | null =>
  /^enviei a minha logo$/i.test(t.trim()) ? true : /n[ãa]o tenho|sem logo|n[ãa]o tem logo|pular/i.test(t) ? false : null;
export function lerOferta(t: string): string[] {
  if (/^\s*pular\s*$/i.test(t)) return [];
  return t.split(/\n|,|;/).map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter((x) => x && !/^ex\.?:?$/i.test(x)).slice(0, 30).map((x) => x.slice(0, 120));
}

/* ----- Perguntas ----- */

const perguntarNome = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message: b.marca?.tem
    ? `${abertura}✍️ **Qual é o nome da sua marca?**`
    : `${abertura}✍️ **Que nome você quer dar pra loja?** Se ainda não pensou, eu sugiro alguns.`,
  actions: b.marca?.tem ? [] : respostas(["Me sugere nomes"]),
  briefing: { ...b, etapa: "nome" },
});

const sugerirNome = (b: BriefingDaLoja): RespostaDemo => {
  const nomes = sugerirNomes(b);
  return {
    message: `Que tal **${nomes[0]}**, **${nomes[1]}** ou **${nomes[2]}**? Qual você prefere? Pode escrever outro também.`,
    actions: respostas(nomes),
    briefing: { ...b, etapa: "nome" },
  };
};

const perguntarLogo = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message: `${abertura}🖼️ **Me manda a logo da sua marca?** Toca em Enviar logo aqui embaixo. Se não tiver, tudo bem.`,
  actions: [],
  briefing: { ...b, etapa: "logo" },
});

const perguntarOferta = (b: BriefingDaLoja, abertura = ""): RespostaDemo => {
  const pergunta =
    b.tipo === "servico"
      ? "**Quais serviços você oferece?** Um por linha."
      : b.tipo === "curso"
        ? "**Quais cursos você vai vender?** Um por linha."
        : b.produtos === "ambos"
      ? "**Quais produtos próprios você vai vender além dos do catálogo?** Escreve um por linha, com o preço se já souber."
      : "**Quais produtos você vai vender?** Escreve um por linha, com o preço se já souber.";
  return { message: `${abertura}📝 ${pergunta}\n\n${exemploDeProdutos(b)}`, actions: respostas(["Pular"]), briefing: { ...b, etapa: "oferta" } };
};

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

const perguntarModelo = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message: `${abertura}${PERGUNTA_DO_MODELO}`,
  actions: respostas(["Variedades", "Leve", "Minimalista", "Escolhe por mim"]),
  briefing: { ...b, etapa: "modelo" },
});


/** Grupos de loja física: casam o nicho com categorias parecidas do catálogo e o exemplo do diferencial. */
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const GRUPOS_DE_LOJA = [
  { nome: "eletrônicos", nicho: /eletr[oô]nic|eletronica|tecnologia|gadget|informatica|celular/, categoria: /eletr|informatica|fone|caixa.*som|som\b|ilumina|led|celular|carregador|gamer|camera|smart|tecnologia/, exemplo: "a garantia, a curadoria, o atendimento" },
  { nome: "beleza", nicho: /beleza|maquiagem|cosmetic|skin ?care|cabelo|perfum|unha/, categoria: /beleza|maquiagem|cosmetic|cabelo|perfum|cuidado pessoal|unha/, exemplo: "os produtos testados, a curadoria, o atendimento" },
  { nome: "casa", nicho: /\bcasa\b|decora|cozinha|utensilio|lar\b|organiza/, categoria: /casa|decora|cozinha|utensilio|organiza|banheiro/, exemplo: "a qualidade dos materiais, a curadoria, o atendimento" },
  { nome: "moda", nicho: /roupa|moda|vestido|camis|cal[cç]a|bolsa|sapato|tenis|lingerie|fitness/, categoria: /roupa|moda|vestu|cal[cç]ado|bolsa|acessorios de moda/, exemplo: "o tecido, o caimento, o atendimento" },
];
const grupoDaLoja = (nicho: string) => { const n = semAcento(nicho); return GRUPOS_DE_LOJA.find((g) => g.nicho.test(n)); };
/** Exemplo da pergunta do diferencial conforme o tipo e o nicho da loja (sem promessa de frete, prazo ou desconto). */
export function exemploDoDiferencial(b: Pick<BriefingDaLoja, "tipo" | "nicho">): string {
  if (b.tipo !== "fisico") return EXEMPLOS_DO_DIFERENCIAL[b.tipo];
  return grupoDaLoja(b.nicho)?.exemplo ?? "a curadoria, a qualidade, o atendimento";
}
/** Categorias do catálogo parecidas com o nicho (ex.: "eletrônicos" → Informática, Fones de Ouvido…). */
export function categoriasParecidas<C extends { nome: string }>(nicho: string, categorias: C[]): { grupo: string; categorias: C[] } | null {
  const g = grupoDaLoja(nicho);
  if (!g) return null;
  const achadas = categorias.filter((c) => g.categoria.test(semAcento(c.nome)));
  return achadas.length ? { grupo: g.nome, categorias: achadas } : null;
}

const perguntarDiferencial = (b: BriefingDaLoja, abertura = ""): RespostaDemo => ({
  message:
    `${abertura}⭐ **Agora a pergunta mais importante: por que alguém compraria de você e não de outra loja de ${b.nicho}?**\n` +
    `Pode ser ${exemploDoDiferencial(b)}, a sua história… Escreve do seu jeito que eu coloco na loja com as suas palavras.`,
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
    `${abertura}📦 **Você vai vender produtos seus ou quer usar o catálogo da Velo?**\n` +
    "No catálogo, os produtos vêm de fornecedores brasileiros e você não precisa ter nada em estoque.",
  actions: respostas(["Meus próprios produtos", "Usar o catálogo da Velo", "Os dois"]),
  briefing: { ...b, etapa: "produtos" },
});

const perguntarCategorias = (
  b: BriefingDaLoja,
  categorias: { nome: string; quantidade: number }[],
  abertura = "",
): RespostaDemo => {
  const sugeridas = categoriasQueBatem(b.termos.join(" "), categorias);
  const terceiraFrase = sugeridas.length
    ? `Pode marcar mais de um; ${sugeridas.join(" e ")} pode combinar com o que você pediu.`
    : "Pode marcar mais de um.";
  return {
    message: `${abertura}📦 **Que tipos de produto do catálogo você quer na loja?** Os produtos, as fotos e os preços já estão prontos no catálogo da Velo, você só escolhe. ${terceiraFrase}`,
    actions: respostas([...categorias.map((c) => c.nome), "De tudo um pouco"]),
    briefing: { ...b, etapa: "categorias" },
  };
};

const finalizarEscolhaDeProdutos = (b: BriefingDaLoja, ids: string[]): RespostaDemo => {
  const comEscolha = { ...b, produtosEscolhidos: ids };
  const abertura = ids.length ? `Anotei os ${ids.length} produtos que você escolheu.` : "Eu escolho os produtos do catálogo para você.";
  if (!b.revisando && b.produtos === "ambos") return perguntarOferta(comEscolha, `${abertura}\n\n`);
  return resumo({ ...comEscolha, oferta: b.produtos === "catalogo" ? [] : b.oferta }, abertura);
};

const mostrarEscolhaDeProdutos = async (b: BriefingDaLoja, abertura = ""): Promise<RespostaDemo> => {
  const produtos = await produtosParaALoja({ ...b, produtosEscolhidos: undefined }, MAXIMO_DE_PRODUTOS_ESCOLHIDOS);
  if (!produtos.length) return depoisDe({ ...b, produtosEscolhidos: [] }, "Não consegui mostrar os produtos agora. Vou separá-los na hora de criar a loja.\n\n");
  return {
    message: `${abertura}Toque nos produtos para marcar ou desmarcar, até ${MAXIMO_DE_PRODUTOS_ESCOLHIDOS}. Depois confirme a seleção ou peça para eu escolher.`,
    actions: [{
      type: "store_products",
      label: "Escolher produtos da loja",
      products: produtos.map((p) => ({
        product_id: p.id,
        product: {
          id: p.id,
          title: p.title,
          image_url: p.imagem,
          suggested_price: p.preco,
          margin_percent: null,
          route: `/dashboard/catalogo/${p.id}`,
        },
      })),
    }],
    briefing: { ...b, etapa: "categorias" },
  };
};

const resumo = (b: BriefingDaLoja, abertura = "✅ Prontinho!"): RespostaDemo => {
  const final: BriefingDaLoja = { ...b, etapa: "resumo", revisando: false };
  const aviso = AVISO_DO_TIPO[b.tipo];
  return {
    message: [
      b.nomeDaLoja ? `${abertura} A **${b.nomeDaLoja}** vai ser uma loja de ${b.nicho}. Olha como ficou:` : `${abertura} Olha como ficou a sua loja:`,
      [
        b.nomeDaLoja ? `- **Nome:** ${b.nomeDaLoja}` : "",
        `- **Loja de:** ${b.nicho}`,
        `- **Tipo:** ${ROTULO_DO_TIPO[b.tipo]}`,
        `- **Marca:** ${b.marca?.tem ? `a sua (logo, cores${b.marca.fonte ? ` e fonte ${b.marca.fonte}` : ""})` : "criada agora"}`,
        b.publico ? `- **Pra quem:** ${b.publico}` : "",
        `- **Personalidade:** ${b.estilo}${(() => {
          const p = personalidadeDe(b.estilo);
          // "Elegante (bem sofisticada)" já traz as palavras da pessoa: não repete a descrição.
          return p && !b.estilo?.includes("(") ? ` (${dadosDaPersonalidade(p).descricao})` : "";
        })()}`,
        perguntaModeloDaLoja(b) ? `- **Estilo da loja:** ${linhaDoModelo(b)}` : "",
        `- **Cores:** ${b.cores}`,
        b.diferencial ? `- **Diferencial:** ${b.diferencial}` : "",
        `- **Produtos:** ${b.produtosEscolhidos?.length ? `os ${b.produtosEscolhidos.length} que você escolheu` : descreverProdutos(b)}`,
        b.temLogo === true ? "- **Logo:** enviada" : b.temLogo === false ? "- **Logo:** sem logo por enquanto" : "",
        b.oferta?.length ? `- **${nomeDaOferta(b.tipo)[0].toUpperCase() + nomeDaOferta(b.tipo).slice(1)} listados:** ${b.oferta.length}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      aviso ? `> ${aviso}` : "",
      "Quer trocar alguma coisa? É só me dizer o quê. Toque em **Criar meu site** e eu monto tudo aqui na sua frente.",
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
  if (b.nomeDaLoja === undefined) return perguntarNome(b, abertura);
  if (b.marca.tem && b.temLogo === undefined) return perguntarLogo(b, abertura);
  if (b.marca.tem && !b.cores) return perguntarCores(b, abertura);
  if (b.marca.tem && b.marca.fonte === undefined) return perguntarFonte(b, abertura);
  if (b.publico === undefined) return perguntarPublico(b, abertura);
  if (!b.estilo) return perguntarEstilo(b, abertura);
  if (perguntaModeloDaLoja(b) && !b.modeloRespondido) return perguntarModelo(b, abertura);
  if (!b.cores) return perguntarCores(b, abertura);
  if (b.diferencial === undefined) return perguntarDiferencial(b, abertura);
  if (!b.produtos) {
    if (tipoUsaCatalogo(b.tipo)) return perguntarProdutos(b, abertura);
    return perguntarOferta(
      { ...b, produtos: "proprios" },
      `${abertura}Como é uma loja de ${ROTULO_DO_TIPO[b.tipo]}, o que você vende é seu: o catálogo da Velo tem só produtos físicos.\n\n`,
    );
  }
  if (b.oferta === undefined) {
    if (b.produtos === "catalogo") return resumo({ ...b, oferta: [] }, abertura || "✅ Prontinho!");
    return perguntarOferta(b, abertura);
  }
  return resumo(b, abertura || "✅ Prontinho!");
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
  produtosDaLoja?: string[],
  fotos = 0,
): Promise<RespostaDemo> {
  if (fotos > 0) return { message: (fotos === 1 ? "Recebi a sua foto." : `Recebi as suas ${fotos} fotos.`) + RODAPE, actions: [], briefing: null };
  const r = (await responderVenda(mensagem, historico, produto)) ?? (await responder(mensagem, historico, produtosDaLoja));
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
  if (querCriarLoja(mensagem)) return null;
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

async function responder(mensagem: string, historico: Historico, produtosDaLoja?: string[]): Promise<RespostaDemo> {
  const texto = mensagem.trim();
  const b = ultimoBriefing(historico);

  if (/come[çc]ar outra loja|trocar o tipo de loja|outra loja/i.test(texto)) return lojaNova();

  const ultima = [...historico].reverse().find((m) => m.role === "assistant");
  const escolhendoProdutos = ultima?.product_data?.actions?.some((a) => a.type === "store_products") ?? false;
  if (b && escolhendoProdutos && (b.produtos === "catalogo" || b.produtos === "ambos")) {
    if (escolheuPorMim(texto)) return finalizarEscolhaDeProdutos(b, []);
    const ids = [...new Set(produtosDaLoja ?? [])].slice(0, MAXIMO_DE_PRODUTOS_ESCOLHIDOS);
    if (!ids.length) return mostrarEscolhaDeProdutos(b);
    return finalizarEscolhaDeProdutos(b, ids);
  }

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
    if (/\bnome\b/i.test(texto)) return perguntarNome({ ...b, revisando: true }, "Tranquilo! ");
    if (/logo/i.test(texto) && b.marca?.tem) return perguntarLogo({ ...b, revisando: true }, "Tranquilo! ");
    if (/marca/i.test(texto)) return perguntarMarca({ ...b, marca: undefined, cores: undefined, estilo: undefined, nomeDaLoja: undefined, temLogo: undefined }, "Tranquilo! ");
    if (/estilo da loja|modelo da loja/i.test(texto) && perguntaModeloDaLoja(b)) return perguntarModelo({ ...b, revisando: true }, "Tranquilo! ");
    if (/estilo|personalidade/i.test(texto)) return perguntarEstilo({ ...b, revisando: true }, "Tranquilo! ");
    if (/p[úu]blico|cliente|pra quem/i.test(texto)) return perguntarPublico({ ...b, revisando: true }, "Tranquilo! ");
    if (/diferencial/i.test(texto)) return perguntarDiferencial({ ...b, revisando: true }, "Tranquilo! ");
    if (/fonte/i.test(texto) && b.marca?.tem) return perguntarFonte({ ...b, revisando: true }, "Tranquilo! ");
    if (/cor/i.test(texto)) return perguntarCores({ ...b, revisando: true }, "Tranquilo! ");
    if (/produto/i.test(texto) && tipoUsaCatalogo(b.tipo) && (b.produtos === "catalogo" || b.produtos === "ambos"))
      return mostrarEscolhaDeProdutos({ ...b, revisando: true }, "Tranquilo! ");
    if (/lista|servi[çc]o|curso|oferta/i.test(texto) || (/produto/i.test(texto) && !tipoUsaCatalogo(b.tipo)))
      return perguntarOferta({ ...b, revisando: true }, "Tranquilo! ");
    if (/produto/i.test(texto) && tipoUsaCatalogo(b.tipo)) return perguntarProdutos({ ...b, revisando: true });
    return {
      message: "Claro! O que você quer mudar?",
      actions: respostas([
        "Mudar o nome",
        ...(b.marca?.tem ? ["Mudar a logo"] : []),
        "Mudar a marca",
        "Mudar a personalidade",
        ...(perguntaModeloDaLoja(b) ? ["Muda o estilo da loja"] : []),
        "Mudar o público",
        "Mudar as cores",
        "Mudar o diferencial",
        ...(b.marca?.tem ? ["Mudar a fonte"] : []),
        ...(tipoUsaCatalogo(b.tipo) ? ["Mudar os produtos"] : []),
        b.tipo === "fisico" ? "Mudar a lista de produtos" : `Mudar os ${nomeDaOferta(b.tipo)}`,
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
    const base: BriefingDaLoja = { ...b, marca: { tem }, cores: undefined, revisando: false, ...(tem ? {} : { temLogo: false }) };
    return depoisDe(base, tem ? "Show! Então a loja vai ficar com a **cara da sua marca**.\n\n" : "Tranquilo! A gente cria a sua marca juntos agora.\n\n");
  }

  if (b.etapa === "nome") {
    if (pedeSugestaoDeNome(texto)) return sugerirNome(b);
    const nomeDaLoja = limparNomeDaLoja(texto);
    if (nomeDaLoja.length < 2) return perguntarNome(b);
    return depoisDe({ ...b, nomeDaLoja }, `Lindo nome: **${nomeDaLoja}**.\n\n`);
  }

  if (b.etapa === "logo") {
    const temLogo = respondeuLogo(texto);
    if (temLogo === null) return perguntarLogo(b);
    return depoisDe({ ...b, temLogo }, temLogo ? "Recebi a sua logo!\n\n" : "Tudo bem, a loja fica sem logo por enquanto.\n\n");
  }

  if (b.etapa === "oferta") {
    const oferta = lerOferta(texto);
    return depoisDe({ ...b, oferta }, oferta.length ? "Anotado!\n\n" : "");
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

  if (b.etapa === "modelo") {
    const m = lerModeloDaLoja(texto);
    if (!m) return perguntarModelo(b);
    if (m === "por_mim") return depoisDe({ ...b, modeloDaLoja: undefined, modeloRespondido: true }, `${FRASE_MODELO_POR_MIM}\n\n`);
    return depoisDe({ ...b, modeloDaLoja: m, modeloRespondido: true }, `Fechado: loja no estilo ${ROTULO_DO_MODELO[m]}.\n\n`);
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
    if (!querCatalogo) return depoisDe({ ...b, produtos: "proprios", categorias: undefined, noCatalogo: null });

    const origem = /os dois|ambos|tamb[ée]m/i.test(texto) ? "ambos" : "catalogo";
    const base: BriefingDaLoja = { ...b, produtos: origem, categorias: undefined, oferta: undefined, noCatalogo: null };
    let achados = -1;
    if (b.nicho !== NICHO_GERAL) {
      try {
        achados = (await produtosParaALoja(base, 8)).length;
      } catch {
        achados = -1;
      }
    }
    let categorias;
    try {
      categorias = await listarCategoriasDoCatalogo();
      if (!categorias.length) throw new Error("Sem categorias");
    } catch {
      return depoisDe({ ...base, categorias: [] }, "Separo os produtos do catálogo na hora de criar a loja.\n\n");
    }
    const parecidas = categoriasParecidas(b.nicho, categorias);
    if (parecidas) categorias = [...parecidas.categorias, ...categorias.filter((c) => !parecidas.categorias.includes(c))];
    const abertura = parecidas
      ? `Separei as categorias de ${parecidas.grupo} do catálogo:\n\n`
      : achados === 0 ? `Ainda não temos ${b.nicho} no catálogo, mas tem estas opções prontas pra vender:\n\n` : "";
    return perguntarCategorias({ ...base, noCatalogo: achados >= 0 ? achados : null }, categorias, abertura);
  }

  if (b.etapa === "categorias") {
    const deTudo = /^de tudo um pouco[.!]?$/i.test(texto);
    let selecionadas: string[] = [];
    let disponiveis: { nome: string; quantidade: number }[] = [];
    if (!deTudo) {
      try {
        disponiveis = await listarCategoriasDoCatalogo();
        selecionadas = categoriasQueBatem(texto, disponiveis);
      } catch {
        return depoisDe({ ...b, categorias: [], noCatalogo: null }, "Separo os produtos do catálogo na hora de criar a loja.\n\n");
      }
      if (!selecionadas.length) return perguntarCategorias(b, disponiveis, "Não encontrei essa opção hoje, escolha uma das categorias:\n\n");
    }
    const nicho = deTudo
      ? NICHO_GERAL
      : b.nicho === NICHO_GERAL && selecionadas.length
        ? selecionadas[0].toLowerCase()
        : b.nicho;
    const base: BriefingDaLoja = {
      ...b,
      nicho,
      termos: nicho === NICHO_GERAL ? [] : nicho !== b.nicho ? termosDoNicho(nicho) : b.termos,
      categorias: selecionadas,
    };
    let total: number;
    try {
      total = await contarProdutosDoCatalogo(selecionadas);
    } catch {
      return depoisDe({ ...base, noCatalogo: null }, "Separo os produtos do catálogo na hora de criar a loja.\n\n");
    }
    if (total === 0 && !deTudo) {
      return perguntarCategorias(b, disponiveis, "Essas opções ficaram sem produtos agora, escolha outras:\n\n");
    }
    try {
      return await mostrarEscolhaDeProdutos({ ...base, noCatalogo: total }, `Separei produtos ${selecionadas.length ? `de ${selecionadas.join(" e ")}` : "do catálogo"} para a sua loja. `);
    } catch {
      return depoisDe({ ...base, noCatalogo: total, produtosEscolhidos: [] }, "Não consegui mostrar os produtos agora. Vou separá-los na hora de criar a loja.\n\n");
    }
  }

  // Resumo já mostrado e a pessoa escreveu outra coisa.
  return resumo(b, "Anotado.");
}
