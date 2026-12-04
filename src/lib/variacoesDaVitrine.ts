/*
  Variações da Vitrine moda: cada loja gerada pelo Tilo sai com uma combinação
  de desenho (por enquanto, o topo), para não ficar tudo igual.

  A escolha é determinística a partir do nome, do nicho e da `variante` (número
  sorteado quando a loja é criada e gravado nos dados): a mesma loja sempre sai
  igual (reabrir o editor, gravar, mostrar de novo), e duas lojas com o mesmo
  nome saem diferentes. Lojas antigas, sem `variante`, seguem a escolha de antes.

  Também aqui: o menu e as categorias da loja de moda, tirados dos produtos da
  pessoa (categoria do catálogo ou a primeira palavra do produto que ela
  listou, no plural). Nada inventado.
*/

import type { Personalidade } from "./personalidadeDaMarca";

export type VariacaoDoTopo = "escuro" | "centralizado" | "claro" | "escuro-centralizado" | "esportivo" | "sobre-a-capa" | "minimo";

export const VARIACOES_DO_TOPO: { id: VariacaoDoTopo; nome: string }[] = [
  { id: "escuro", nome: "Escuro, menu em linha" },
  { id: "centralizado", nome: "Claro, marca no centro" },
  { id: "claro", nome: "Claro, menu no centro" },
  { id: "escuro-centralizado", nome: "Escuro, marca no centro" },
  // Loja de esporte: barrinha de ajuda em cima, menu forte no centro, busca em pílula.
  { id: "esportivo", nome: "Esportivo, busca em pílula" },
  // Topo translúcido por cima da foto da capa, aviso com setas.
  { id: "sobre-a-capa", nome: "Vidro sobre a capa" },
  // Só a capa "revista": nada de barra, só palavras pequenas por cima da foto (o nome enorme fica na capa).
  { id: "minimo", nome: "Mínimo, só palavras" },
];

/**
 * Topos que combinam com cada personalidade (26/11/2026: o topo era sorteado só
 * pelo nome e parecia sempre o mesmo). A loja escolhe um dos dois pela semente.
 */
export const TOPOS_DA_PERSONALIDADE: Record<Personalidade, [VariacaoDoTopo, VariacaoDoTopo]> = {
  energia: ["esportivo", "escuro"],
  ousada: ["escuro", "sobre-a-capa"],
  elegante: ["centralizado", "escuro-centralizado"],
  minimalista: ["claro", "centralizado"],
  acolhedora: ["sobre-a-capa", "claro"],
};

/** Hash FNV-1a de 32 bits (estável entre navegadores). */
export function semente(texto: string): number {
  let h = 0x811c9dc5;
  for (const ch of texto.toLowerCase().trim()) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Capas da Vitrine moda. Cada uma tem enquadramento de foto, fonte, textos e
 * botões próprios, e pede à IA uma cena que combine (generate-store-banner).
 */
export type VariacaoDaCapa = "cheia" | "estudio" | "cartao" | "marca" | "rodape" | "dividida" | "mosaico" | "revista";

/*
  Cenários da foto da capa (em inglês, como o resto do prompt). 26/11/2026: "estúdio com
  janela", "fundo bege" e luz suave davam cara de banco de imagem. Seguem a direção de arte
  das campanhas de referência (luz dura, noite com cor de cinema, contraluz), sem copiar foto.
*/
const CENARIOS_DE_RUA = [
  { nome: "Céu aberto visto de baixo", cena: "Low-angle 35mm shot, deep-blue sky, hard sun, crisp black shadows, punchy contrast." },
  { nome: "Pista de corrida no fim da tarde", cena: "Running track at sunset, low sun behind them (rim light, lens flare), warm cinematic grade." },
  { nome: "Rua da cidade à noite", cena: "City street at blue hour, wet asphalt, far lights blurred to bokeh (no signs), moody cinematic grade." },
  { nome: "Concreto ao sol do meio-dia", cena: "Raw concrete steps, hard midday sun, graphic black shadows, high contrast, film grain." },
];
// Fundo claro do lado do título (o letreiro é escuro), mas com luz de campanha, nunca janela e bege.
const CENARIOS_DE_ESTUDIO = [
  { nome: "Preto e branco de estúdio", cena: "Black-and-white photo, pale grey seamless studio, one hard key light, crisp floor shadow, deep blacks." },
  { nome: "Flash direto em fundo claro", cena: "Pale seamless backdrop, hard direct flash, sharp dark shadow on the wall behind, punchy contrast." },
  { nome: "Galpão de concreto claro", cena: "Pale concrete warehouse, hard daylight from above, strong shadows, documentary feel, film grain." },
];
const CENARIOS_DE_SOL = [
  { nome: "Parede ao sol com sombra diagonal", cena: "Plaster wall, strong diagonal sun shadow, golden hour, 35mm film grain." },
  { nome: "Quadra ao ar livre", cena: "Outdoor court, chain-link fence, late hard sun, long shadows, 35mm film grain." },
];
const CENARIOS_DE_FLASH = [
  { nome: "Fundo na cor da loja com flash", cena: "Seamless backdrop in the store's boldest color, hard direct flash, deep shadow behind, saturated." },
  { nome: "Estúdio escuro com luz de contorno", cena: "Low-key black studio, one hard rim light outlining the body, deep shadows, dramatic." },
];

/**
 * Onde a pessoa fica na foto; o título da capa vai para o outro lado. "pontas" (só no modelo solar):
 * uma pessoa em cada borda e o título no meio, entre elas.
 */
export type LadoDaFoto = "direita" | "esquerda" | "centro" | "pontas";

export const VARIACOES_DA_CAPA: {
  id: VariacaoDaCapa;
  nome: string;
  /** Tem linha de texto abaixo do título. */
  comTexto: boolean;
  /** Tem segundo botão (contorno). */
  doisBotoes: boolean;
  /** Cenários possíveis (cena em inglês, como o resto do prompt; nome para mostrar); um por loja. */
  cenarios: { nome: string; cena: string }[];
  /** Quantas pessoas cabem nesse desenho. */
  pessoas: (1 | 2 | 3)[];
}[] = [
  { id: "cheia", nome: "Foto cheia, título forte", comTexto: false, doisBotoes: false, cenarios: CENARIOS_DE_RUA, pessoas: [1, 2, 1, 2, 3] },
  // O letreiro de campanha tem um botão só.
  { id: "estudio", nome: "Estúdio claro, título em serifa", comTexto: true, doisBotoes: false, cenarios: CENARIOS_DE_ESTUDIO, pessoas: [1, 2, 1, 2, 3] },
  { id: "cartao", nome: "Cartão editorial", comTexto: true, doisBotoes: false, cenarios: CENARIOS_DE_SOL, pessoas: [1, 1, 2] },
  // O nome da loja vai por cima: uma pessoa só, no centro.
  { id: "marca", nome: "Marca no centro", comTexto: false, doisBotoes: false, cenarios: CENARIOS_DE_FLASH, pessoas: [1] },
  /*
    27/11/2026, pedido do dono: "é sempre o mesmo modelo com cores e imagens diferentes".
    As quatro capas acima são todas foto com o texto de um lado. Estas mudam a primeira
    tela inteira, como as lojas de referência (só o desenho, nada delas):
    - rodape (loja de esporte): foto alta de ponta a ponta, título enorme embaixo, no canto;
    - dividida (boutique): metade num bloco de cor com o título, metade foto;
    - mosaico: a capa grande e as duas fotos dos atalhos ao lado, cada uma com a sua categoria;
    - revista (moda editorial): o nome da loja enorme por cima da foto, topo só com palavras.
  */
  { id: "rodape", nome: "Foto alta, título embaixo", comTexto: true, doisBotoes: false, cenarios: CENARIOS_DE_RUA, pessoas: [1, 2, 3] },
  { id: "dividida", nome: "Metade cor, metade foto", comTexto: true, doisBotoes: false, cenarios: [...CENARIOS_DE_ESTUDIO, ...CENARIOS_DE_FLASH], pessoas: [1, 1, 2] },
  { id: "mosaico", nome: "Mosaico de três fotos", comTexto: false, doisBotoes: false, cenarios: [...CENARIOS_DE_RUA, ...CENARIOS_DE_SOL], pessoas: [1, 2] },
  { id: "revista", nome: "Nome enorme sobre a foto", comTexto: false, doisBotoes: false, cenarios: [CENARIOS_DE_ESTUDIO[0], ...CENARIOS_DE_FLASH, CENARIOS_DE_RUA[2]], pessoas: [1, 2] },
];

/** A capa usa o letreiro de campanha (foto com o texto de um lado). */
export const capaComLetreiro = (capa: VariacaoDaCapa) => capa === "cheia" || capa === "estudio" || capa === "cartao";

/** Escolhe um item de uma lista pela semente (com um "sal" para cada escolha não andar junto). */
export function escolher<T>(lista: T[], s: number, sal: number): T {
  const misturado = Math.imul((s ^ sal) >>> 0, 0x9e3779b1) >>> 0;
  return lista[(misturado >>> 7) % lista.length];
}

/**
 * Letreiro da capa "foto cheia" (26/11/2026: título numa linha só + botão branco parecia
 * banner genérico). Três jeitos de campanha, como nas lojas de referência:
 * - mista: chamada pequena, 1ª linha em serifa itálica, 2ª em sans pesada enorme, frase, botão de contorno;
 * - selo: etiqueta num selo de contorno, título dentro de uma moldura arredondada, frase, botão de contorno;
 * - gigante: título empilhado em letra de impacto enorme, etiqueta num selo de pé ao lado, link com seta;
 * - limpo (minimalista): fio fino com a chamada, título enorme em sans média, frase curta, link sublinhado.
 * Vale em toda capa com foto, menos a "marca no centro".
 */
export type LetreiroDaCapa = "mista" | "selo" | "gigante" | "limpo";

export const LETREIROS_DA_PERSONALIDADE: Record<Personalidade, LetreiroDaCapa[]> = {
  energia: ["selo", "gigante"],
  ousada: ["gigante", "selo"],
  elegante: ["mista"],
  minimalista: ["limpo"],
  acolhedora: ["mista"],
};

/*
  Estrutura da página abaixo da capa (26/11/2026: toda loja de roupa saía com as
  mesmas seções na mesma ordem). Cinco jeitos, tirados do desenho de lojas de
  moda de referência (só a estrutura: nada de foto, texto ou oferta delas):
  - classica: categorias em quadrados, faixa escura, duas vitrines, três atalhos;
  - esportiva: categorias grandes com o nome embaixo, vitrines em carrossel com
    "Ver todos" e setas, duas fotos lado a lado com botão branco, chamada em letra enorme;
  - boutique: categorias em retrato com botão "Comprar", duas fotos lado a lado
    logo depois, cartões de produto com botão "Comprar";
  - editorial: poucas palavras, as peças primeiro, duas fotos de ponta a ponta;
  - noturna: página escura, títulos enormes com ponto na cor da marca.
*/
export type SecaoDaModa = "categorias" | "chamada" | "novidades" | "essenciais" | "atalhos" | "avaliacoes" | "frase" | "newsletter";
export type EstruturaDaPagina = "classica" | "esportiva" | "boutique" | "editorial" | "noturna";

export type DesenhoDaPagina = {
  id: EstruturaDaPagina;
  nome: string;
  /** Seções entre a capa e o rodapé, na ordem. A newsletter fecha a página em todas. */
  ordem: SecaoDaModa[];
  categorias: "quadrados" | "retratos" | "legenda";
  chamada: "faixa" | "manifesto";
  produtos: "grade" | "carrossel" | "comprar";
  atalhos: "cartoes" | "dupla";
  /** Fundo escuro na página inteira. */
  escura: boolean;
};

export const ESTRUTURAS_DA_PAGINA: DesenhoDaPagina[] = [
  {
    id: "classica",
    nome: "Clássica",
    ordem: ["categorias", "chamada", "novidades", "essenciais", "atalhos", "avaliacoes", "frase", "newsletter"],
    categorias: "quadrados",
    chamada: "faixa",
    produtos: "grade",
    atalhos: "cartoes",
    escura: false,
  },
  {
    id: "esportiva",
    nome: "Esportiva",
    ordem: ["categorias", "novidades", "atalhos", "essenciais", "chamada", "avaliacoes", "newsletter"],
    categorias: "legenda",
    chamada: "manifesto",
    produtos: "carrossel",
    atalhos: "dupla",
    escura: false,
  },
  {
    id: "boutique",
    nome: "Boutique",
    ordem: ["categorias", "atalhos", "novidades", "chamada", "essenciais", "avaliacoes", "frase", "newsletter"],
    categorias: "retratos",
    chamada: "faixa",
    produtos: "comprar",
    atalhos: "dupla",
    escura: false,
  },
  {
    id: "editorial",
    nome: "Editorial",
    ordem: ["novidades", "atalhos", "essenciais", "categorias", "frase", "newsletter"],
    categorias: "legenda",
    chamada: "faixa",
    produtos: "grade",
    atalhos: "dupla",
    escura: false,
  },
  {
    id: "noturna",
    nome: "Noturna",
    ordem: ["chamada", "novidades", "categorias", "essenciais", "atalhos", "avaliacoes", "newsletter"],
    categorias: "legenda",
    chamada: "manifesto",
    produtos: "carrossel",
    atalhos: "cartoes",
    escura: true,
  },
];

/** Estruturas que combinam com cada personalidade; a loja escolhe uma pela semente. */
export const ESTRUTURAS_DA_PERSONALIDADE: Record<Personalidade, EstruturaDaPagina[]> = {
  energia: ["esportiva", "noturna"],
  ousada: ["noturna", "esportiva"],
  elegante: ["editorial", "boutique"],
  minimalista: ["editorial", "classica"],
  acolhedora: ["boutique", "classica"],
};

export const desenhoDaPagina = (id: EstruturaDaPagina) => ESTRUTURAS_DA_PAGINA.find((e) => e.id === id) ?? ESTRUTURAS_DA_PAGINA[0];

export type VariacoesDaVitrine = {
  topo: VariacaoDoTopo;
  nomeDoTopo: string;
  capa: VariacaoDaCapa;
  nomeDaCapa: string;
  /** Onde a pessoa fica na foto (o título vai para o outro lado). */
  lado: LadoDaFoto;
  /** Semente para escolher os textos. */
  semente: number;
  letreiro: LetreiroDaCapa;
  /** Estrutura da página abaixo da capa. */
  pagina: DesenhoDaPagina;
  /**
   * Jeito das letras dos títulos (o de uma personalidade). Vem da referência da loja: loja de
   * esporte com letra de impacto mesmo sendo "elegante". A voz dos textos segue a personalidade.
   */
  letra: Personalidade | null;
  /** Desenho do bloco de atalhos com foto. */
  atalhos: DesenhoDosAtalhos;
  /** Modelo inteiro da loja (topo, capa, seções, letras, rodapé): o clássico ou um com desenho próprio. */
  modelo: ModeloDaVitrine;
};

/*
  Modelo inteiro da loja (27/11/2026). O dono mostrou que trocar capa, topo e atalhos não
  bastava: "o problema não é o desenho, é o estilo, você está usando o mesmo template para
  todos". Loja de esporte e loja premium ganharam um modelo próprio, do topo ao rodapé
  (VitrineEsporte e VitrinePremium); as outras seguem na Vitrine moda com as variações.
  Depois (27/11/2026) a loja elegante também ganhou o seu (VitrineElegante), com a
  estrutura da referência que o dono mandou: capa em carrossel, retratos das linhas,
  "foto da categoria + vitrine dela", mosaico de peças com foto grande e "sobre a marca".
*/
/*
  E a loja fitness ganhou um segundo (27/11/2026, VitrineEstudio): o dono disse que o modelo de
  esporte "estiloso" estava bom, mas não podia ir para toda loja fitness; dentro do mesmo segmento
  o estilo muda pelo que o cliente escolhe. Referência mandada: uma loja fitness de topo escuro,
  capa dividida (texto no escuro, foto P&B com uma fita na cor da loja), categorias em quadros
  claros, faixa escura com botão redondo, três vitrines e três cartões de foto.
*/
/*
  E um terceiro (27/11/2026, VitrineSuave), de outra loja fitness que o dono mandou como opção:
  clara e macia, cantos arredondados, capa em dois painéis, três fotos altas e "Sobre a marca".
*/
/*
  E um quarto (27/11/2026, VitrineSolar), mais uma loja fitness que o dono mandou: alegre, de
  verão, capa de foto cheia em carrossel, vitrines de ponta a ponta com o título grande no centro,
  faixa clara com a foto no meio e três fotos altas.
*/
/*
  E mais quatro (27/11/2026). O dono pediu que cada escolha do cliente desse uma loja própria
  ("separe categorizadamente para cada coisa que o cliente pedir") e mandou quatro lojas; só a
  estrutura e o desenho delas:
  - cuidado (VitrineCuidado), loja fitness acolhedora ("aconchegante", nas palavras dele): topo em
    pílula por cima da foto, cartões de categoria arredondados, letra de máquina, verde-escuro e pêssego;
  - vibrante (VitrineVibrante), loja de roupa comum cheia de energia: categorias em círculos, grade
    grande de peças, faixa cinza com foto e título forte;
  - terra (VitrineTerra), loja de roupa comum acolhedora: tons de café e dourado, fotos altas com o
    nome apagado, e blocos "foto alta da categoria + vitrine dela";
  - grafite (VitrineGrafite), loja de roupa comum minimalista: escura, títulos finos espaçados com
    uma linha embaixo, foto com lista ao lado.
*/
export type ModeloDaVitrine = "classico" | "esporte" | "premium" | "elegante" | "estudio" | "suave" | "solar" | "cuidado" | "vibrante" | "terra" | "grafite";

/*
  O que a loja vende manda no modelo, junto com a personalidade (27/11/2026: uma loja de
  roupa elegante "ousada" e uma fitness "cheia de energia" saíram com o mesmo modelo
  esportivo, porque as duas personalidades usavam a mesma lista e o nicho era ignorado).
*/
export type FamiliaDaModa = "esporte" | "alfaiataria" | "premium" | "rua" | "casual";

export function familiaDaModa(nicho: string): FamiliaDaModa {
  if (/fitness|academia|treino|esportiv|yoga|pilates|crossfit|corrida|activewear|atlet/i.test(nicho)) return "esporte";
  if (/elegan|sofistic|alfaiat|social|luxo|chique|festa|formal|execut|gala|noiv|cl[aá]ssic/i.test(nicho)) return "alfaiataria";
  if (/premium|tecnol[oó]gic|\btech\b|b[aá]sicos? de qualidade/i.test(nicho)) return "premium";
  if (/street|urban|skate|oversized|hip ?hop|surf/i.test(nicho)) return "rua";
  return "casual";
}

/*
  Referência da loja (27/11/2026, pedido do dono: "loja de roupa sofisticada deve parecer com
  a Zara, de fitness com a Track&Field"). O tipo de loja escolhe a referência; a personalidade
  só muda letra e voz, e só desempata a loja de roupa em geral (a sofisticada vira editorial).
  Antes a personalidade mandava: duas lojas "elegantes", uma fitness e uma de roupas, saíram
  iguais. Só o desenho das lojas de referência: nada de foto, texto, logo ou nome delas na loja.
*/
/*
  Desenho do bloco de atalhos com foto (27/11/2026: o dono viu a mesma "moldura" — duas fotos
  arredondadas, texto por cima e botão branco — em lojas de referências diferentes):
  - faixa (esporte): duas fotos com o texto e o botão branco por cima;
  - legenda (campanha): fotos retas e o texto embaixo, fora da foto, com botão preto;
  - assimetrica (boutique): uma foto alta e outra mais baixa, título no centro e botão de contorno;
  - colada (editorial): duas fotos de ponta a ponta, sem espaço, nome pequeno e espaçado;
  - cartoes (noite e lojas antigas): três cartões com a foto e o nome;
  - trio (estúdio): três fotos cada uma num painel cinza, legenda pequena e título grande embaixo;
  - vitrais (suave): três fotos altas lado a lado, arredondadas, com o nome fino no centro;
  - painel (solar): três fotos altas retas de ponta a ponta, o nome embaixo e a seta redonda na cor da loja;
  - vidro (cuidado): uma foto grande e duas menores, arredondadas, com o nome numa tarja de vidro;
  - tiras (vibrante): três fotos lado a lado com o nome numa etiqueta preta embaixo;
  - letreiro (terra): três fotos altas com o nome da loja apagado em cima e a categoria em letra grande embaixo;
  - lista (grafite): faixa escura com uma foto à esquerda e os três atalhos em lista à direita.
*/
export type DesenhoDosAtalhos = "faixa" | "legenda" | "assimetrica" | "colada" | "cartoes" | "trio" | "vitrais" | "painel" | "vidro" | "tiras" | "letreiro" | "lista";

/** Desenhos com três atalhos (o 0 é a capa); os outros mostram só o 1 e o 2. */
const TRES_ATALHOS: DesenhoDosAtalhos[] = ["cartoes", "trio", "vitrais", "painel", "vidro", "tiras", "letreiro", "lista"];
export const atalhosDoDesenho = (desenho: DesenhoDosAtalhos) => (TRES_ATALHOS.includes(desenho) ? [0, 1, 2] : [1, 2]);

export type ReferenciaDaLoja =
  | "editorial"
  | "esporte"
  | "estudio"
  | "suave"
  | "solar"
  | "cuidado"
  | "vibrante"
  | "terra"
  | "grafite"
  | "campanha"
  | "noite"
  | "boutique";

export const REFERENCIAS_DA_LOJA: Record<
  ReferenciaDaLoja,
  {
    nome: string;
    paginas: EstruturaDaPagina[];
    capas: VariacaoDaCapa[];
    topos: VariacaoDoTopo[];
    letreiros?: LetreiroDaCapa[];
    /** Letras que combinam com a referência; fora delas, vale a primeira. Sem a lista, a da personalidade. */
    letras?: Personalidade[];
    atalhos: DesenhoDosAtalhos;
    /** Modelo inteiro da loja; sem ele, o clássico (Vitrine moda). */
    modelo?: ModeloDaVitrine;
    /** Ordem própria das seções (página clara), quando o modelo inteiro pede outra. */
    ordem?: SecaoDaModa[];
  }
> = {
  // Moda elegante (como a Morena Rosa): modelo inteiro próprio, organizado por coleções contadas com fotos.
  // Capa "revista": a pessoa no centro da foto e o texto dos dois lados.
  editorial: {
    nome: "Elegante",
    paginas: ["editorial"],
    capas: ["revista"],
    topos: ["minimo"],
    letras: ["elegante", "minimalista"],
    atalhos: "colada",
    modelo: "elegante",
    ordem: ["categorias", "novidades", "atalhos", "chamada", "essenciais", "frase", "newsletter"],
  },
  // Loja de esporte (como a Track&Field): topo claro, capa de campanha com título forte, carrosséis.
  // Loja fitness de estúdio (a 2ª referência fitness do dono): limpa, topo escuro, botões redondos.
  estudio: {
    nome: "Estúdio",
    paginas: ["esportiva"],
    capas: ["dividida"],
    topos: ["escuro"],
    letras: ["minimalista", "elegante", "acolhedora"],
    atalhos: "trio",
    modelo: "estudio",
    ordem: ["categorias", "chamada", "novidades", "essenciais", "atalhos", "avaliacoes", "frase", "newsletter"],
  },
  // Loja fitness suave (a 3ª referência fitness do dono): clara, macia, cantos arredondados.
  suave: {
    nome: "Suave",
    paginas: ["boutique"],
    capas: ["dividida"],
    topos: ["claro"],
    letras: ["acolhedora", "elegante"],
    atalhos: "vitrais",
    modelo: "suave",
    ordem: ["novidades", "atalhos", "chamada", "essenciais", "frase", "newsletter"],
  },
  // Loja fitness solar (a 4ª referência fitness do dono): alegre, de verão, foto cheia e vitrines de ponta a ponta.
  // Capa "cheia": foto de ponta a ponta com a pessoa de um lado e o texto do outro.
  solar: {
    nome: "Solar",
    paginas: ["esportiva"],
    capas: ["cheia"],
    topos: ["claro"],
    letras: ["energia", "acolhedora"],
    atalhos: "painel",
    modelo: "solar",
    ordem: ["novidades", "chamada", "essenciais", "frase", "atalhos", "avaliacoes", "newsletter"],
  },
  // Loja fitness acolhedora ("aconchegante"): verde-escuro e pêssego, tudo arredondado, letra de máquina nos títulos.
  cuidado: {
    nome: "Cuidado",
    paginas: ["boutique"],
    capas: ["cheia"],
    topos: ["sobre-a-capa"],
    letras: ["acolhedora", "elegante"],
    atalhos: "vidro",
    modelo: "cuidado",
    // 27/11/2026: a chamada (foto larga) logo depois das categorias virava "banner atrás de banner"
    // quando a loja não tinha peças. Como na referência, depois da capa vêm as peças.
    ordem: ["categorias", "novidades", "chamada", "atalhos", "essenciais", "frase", "newsletter"],
  },
  // Loja de roupa comum cheia de energia: muita peça, categorias em círculo e títulos com um traço.
  vibrante: {
    nome: "Vibrante",
    paginas: ["classica"],
    capas: ["cheia"],
    topos: ["claro"],
    letras: ["energia", "ousada"],
    atalhos: "tiras",
    modelo: "vibrante",
    ordem: ["categorias", "novidades", "essenciais", "chamada", "atalhos", "newsletter", "frase"],
  },
  // Loja de roupa comum acolhedora: café, creme e dourado, blocos "foto da categoria + vitrine".
  terra: {
    nome: "Terra",
    paginas: ["boutique"],
    capas: ["cheia"],
    topos: ["centralizado"],
    letras: ["acolhedora", "elegante"],
    atalhos: "letreiro",
    modelo: "terra",
    ordem: ["novidades", "atalhos", "categorias", "frase", "newsletter"],
  },
  // Loja de roupa comum minimalista: escura, títulos finos e espaçados com uma linha, foto com lista.
  grafite: {
    nome: "Grafite",
    paginas: ["esportiva"],
    capas: ["cheia"],
    topos: ["escuro"],
    letras: ["minimalista", "ousada"],
    atalhos: "lista",
    modelo: "grafite",
    ordem: ["categorias", "novidades", "chamada", "essenciais", "atalhos", "frase", "avaliacoes", "newsletter"],
  },
  esporte: { nome: "Esporte", paginas: ["esportiva"], capas: ["cheia", "rodape"], topos: ["claro", "esportivo"], letreiros: ["gigante", "selo"], letras: ["energia", "ousada"], atalhos: "faixa", modelo: "esporte" },
  // Roupa em geral com energia (como a Nike): foto alta com o título embaixo ou mosaico.
  campanha: { nome: "Campanha", paginas: ["esportiva"], capas: ["rodape", "mosaico"], topos: ["claro", "esportivo"], letras: ["energia", "ousada"], atalhos: "legenda" },
  // Streetwear e loja ousada (como a Alpha): página escura, foto cheia ou a marca no centro.
  noite: { nome: "Premium", paginas: ["noturna"], capas: ["cheia", "rodape", "marca"], topos: ["escuro", "sobre-a-capa"], letreiros: ["gigante", "selo", "limpo"], letras: ["ousada", "energia", "minimalista"], atalhos: "cartoes", modelo: "premium", ordem: ["novidades", "categorias", "chamada", "essenciais", "atalhos", "frase", "avaliacoes", "newsletter"] },
  // Roupa em geral, acolhedora (como a Atara/ARM): metade cor, cartão ou mosaico, retratos com "Comprar".
  boutique: { nome: "Boutique", paginas: ["boutique", "classica"], capas: ["dividida", "cartao", "mosaico"], topos: ["centralizado", "claro"], atalhos: "assimetrica" },
};

/**
 * Modelo da loja fitness pela personalidade: ousada → esporte (impacto); cheia de energia → solar
 * (alegre, de verão); minimalista → estúdio (limpo, topo escuro); elegante → suave (claro, arredondado);
 * acolhedora → cuidado (aconchegante, verde-escuro e pêssego).
 */
export const FITNESS_DA_PERSONALIDADE: Record<Personalidade, ReferenciaDaLoja> = {
  ousada: "esporte",
  energia: "solar",
  minimalista: "estudio",
  elegante: "suave",
  acolhedora: "cuidado",
};

/**
 * Modelo da loja de roupa comum (não fitness) pela personalidade (27/11/2026, pedido do dono: cada
 * escolha com a sua loja). Antes, toda loja comum saía no modelo elegante e a personalidade só
 * mudava letra e voz.
 */
export const COMUM_DA_PERSONALIDADE: Record<Personalidade, ReferenciaDaLoja> = {
  elegante: "editorial",
  ousada: "noite",
  energia: "vibrante",
  acolhedora: "terra",
  minimalista: "grafite",
};

export function referenciaDaLoja(familia: FamiliaDaModa, personalidade?: Personalidade | null, semente = 0): ReferenciaDaLoja {
  // Fitness: o estilo muda pelo que o cliente escolhe. Sem personalidade ("Escolhe por mim"), a variante sorteia.
  if (familia === "esporte")
    return personalidade ? FITNESS_DA_PERSONALIDADE[personalidade] : escolher<ReferenciaDaLoja>(Object.values(FITNESS_DA_PERSONALIDADE), semente, 0xf17e);
  if (familia === "alfaiataria") return "editorial";
  if (familia === "rua" || familia === "premium") return "noite";
  // Loja de roupa comum: a personalidade escolhe o modelo; "Escolhe por mim" sorteia entre os cinco.
  // Campanha e boutique ficam de reserva, sem loja nova caindo nelas.
  return personalidade ? COMUM_DA_PERSONALIDADE[personalidade] : escolher<ReferenciaDaLoja>(Object.values(COMUM_DA_PERSONALIDADE), semente, 0xc0a1);
}

/** O topo de vidro precisa de foto embaixo dele, de ponta a ponta. */
const capaDeFotoCheia = (capa: VariacaoDaCapa) => capa === "cheia" || capa === "estudio" || capa === "marca" || capa === "rodape" || capa === "revista";

export function variacoesDaVitrine(dados: { nome: string; etiqueta: string; personalidade?: Personalidade | null; variante?: number | null }): VariacoesDaVitrine {
  const temVariante = typeof dados.variante === "number";
  const s = semente(`${dados.nome}|${dados.etiqueta}${temVariante ? `|${dados.variante}` : ""}`);
  if (!temVariante) {
    // Loja criada antes de 27/11/2026: a mesma escolha de sempre (a foto da capa foi gerada para ela).
    const letreiro = escolher<LetreiroDaCapa>(dados.personalidade ? LETREIROS_DA_PERSONALIDADE[dados.personalidade] : ["mista", "selo", "gigante", "limpo"], s, 0x1e7e);
    const pagina = desenhoDaPagina(
      escolher<EstruturaDaPagina>(dados.personalidade ? ESTRUTURAS_DA_PERSONALIDADE[dados.personalidade] : ESTRUTURAS_DA_PAGINA.map((e) => e.id), s, 0x9a6e),
    );
    const capa = escolher(VARIACOES_DA_CAPA.slice(0, 4), s, 0x51a7);
    const daPersonalidade = dados.personalidade ? TOPOS_DA_PERSONALIDADE[dados.personalidade] : null;
    const opcoes = VARIACOES_DO_TOPO.filter(
      (t) => t.id !== "minimo" && (!daPersonalidade || daPersonalidade.includes(t.id)) && !(t.id === "sobre-a-capa" && capa.id === "cartao"),
    );
    // Misturado (não `s % 4`): os bits baixos do FNV saem desequilibrados e um topo quase não aparecia.
    const topo = escolher(opcoes, s, 0x70b0);
    const lado: LadoDaFoto = capa.id === "marca" ? "centro" : escolher<LadoDaFoto>(["direita", "esquerda"], s, 0x1ad0);
    return { topo: topo.id, nomeDoTopo: topo.nome, capa: capa.id, nomeDaCapa: capa.nome, lado, semente: s, letreiro, pagina, letra: dados.personalidade ?? null, atalhos: pagina.atalhos === "dupla" ? (pagina.id === "editorial" ? "colada" : "faixa") : "cartoes", modelo: "classico" };
  }
  // O tipo de loja escolhe a referência; a variante só escolhe dentro dela.
  const familia = familiaDaModa(dados.etiqueta);
  const referencia = REFERENCIAS_DA_LOJA[referenciaDaLoja(familia, dados.personalidade, s)];
  const estrutura = desenhoDaPagina(escolher<EstruturaDaPagina>(referencia.paginas, s, 0x9a6e));
  // Premium: vitrine logo depois da capa (como a referência), página clara com blocos pretos.
  const pagina = referencia.ordem ? { ...estrutura, nome: referencia.nome, ordem: referencia.ordem, escura: false } : estrutura;
  const capa = dadosDaCapa(escolher(referencia.capas, s, 0x51a7));
  // Letreiro (capas com foto e texto de um lado): o da referência; senão, o da personalidade.
  const doJeito: LetreiroDaCapa[] = referencia.letreiros ?? (dados.personalidade ? LETREIROS_DA_PERSONALIDADE[dados.personalidade] : ["mista", "limpo"]);
  const letreiro = escolher<LetreiroDaCapa>(doJeito, s, 0x1e7e);
  const idDoTopo: VariacaoDoTopo =
    capa.id === "revista" ? "minimo" : escolher(referencia.topos.filter((t) => t !== "minimo" && (t !== "sobre-a-capa" || capaDeFotoCheia(capa.id))), s, 0x70b0);
  const topo = VARIACOES_DO_TOPO.find((t) => t.id === idDoTopo) ?? VARIACOES_DO_TOPO[0];
  const letra = referencia.letras
    ? dados.personalidade && referencia.letras.includes(dados.personalidade)
      ? dados.personalidade
      : referencia.letras[0]
    : (dados.personalidade ?? null);
  // Marca no centro e revista: o nome vai por cima da pessoa. Nas outras, a pessoa fica de um lado e o título do outro.
  // Solar: também a dupla nas pontas com o título no meio (como a 2ª capa da referência).
  const lados: LadoDaFoto[] = referencia.modelo === "solar" ? ["direita", "esquerda", "pontas"] : ["direita", "esquerda"];
  // Cuidado: metade das lojas com a 2ª capa da referência (pessoa no centro, título à esquerda e a
  // frase grande à direita). Sorteio à parte para não mexer no lado das lojas que ficam com a 1ª.
  const noCentro = referencia.modelo === "cuidado" && escolher([false, true], s, 0xce47);
  const lado: LadoDaFoto = capa.id === "marca" || capa.id === "revista" || noCentro ? "centro" : escolher<LadoDaFoto>(lados, s, 0x1ad0);
  return { topo: topo.id, nomeDoTopo: topo.nome, capa: capa.id, nomeDaCapa: capa.nome, lado, semente: s, letreiro, pagina, letra, atalhos: referencia.atalhos, modelo: referencia.modelo ?? "classico" };
}

export const dadosDaCapa = (id: VariacaoDaCapa) => VARIACOES_DA_CAPA.find((c) => c.id === id) ?? VARIACOES_DA_CAPA[0];

/** Modelos inteiros que sempre mostram a frase da pessoa na capa. */
const MODELOS_COM_FRASE_NA_CAPA: ModeloDaVitrine[] = ["elegante", "estudio", "suave", "solar", "cuidado", "vibrante", "terra", "grafite"];

/** A capa tem a frase de apoio (`capa.texto`)? No letreiro "gigante" não; nas outras capas, o desenho delas diz. */
export const capaComFrase = (v: { capa: VariacaoDaCapa; letreiro: LetreiroDaCapa; modelo?: ModeloDaVitrine }) =>
  // Modelo elegante: a frase da pessoa fica do outro lado da capa, à direita da foto.
  // Estúdio: a frase vai embaixo do título, no lado escuro da capa.
  MODELOS_COM_FRASE_NA_CAPA.includes(v.modelo ?? "classico") || (capaComLetreiro(v.capa) ? v.letreiro !== "gigante" : dadosDaCapa(v.capa).comTexto);

/** Quem aparece na foto, pelo nicho ("roupas masculinas" → homens). */
export function modelosDaFoto(nicho: string): string {
  if (/masculin|homem|homens|men\b/i.test(nicho)) return "male models";
  if (/feminin|mulher|mulheres|lingerie|moda praia feminina/i.test(nicho)) return "female models";
  if (/infantil|crian[cç]a|kids|beb[eê]/i.test(nicho)) return "child models with a parent";
  return "models (men and women)";
}

/*
  Cena da foto da capa, montada por partes para não sair sempre igual (as
  campanhas de marcas grandes variam lado, quantas pessoas, pose, objeto e
  enquadramento): cenário da capa + quantas pessoas + pose + lado + look da
  moda. Tudo escolhido pela semente da loja (a mesma loja sempre igual) e pelo
  público. Nada de marca, texto ou logo na foto.
*/
type Publico = "masculino" | "feminino" | "infantil" | "misto";

const LOOKS: Record<Publico, string[]> = {
  masculino: [
    "relaxed tailoring: unstructured blazer over a plain tee, wide-leg pleated trousers, loafers",
    "oversized knit sweater, straight light-wash jeans, thin silver chain, sunglasses",
    "linen overshirt open over a tank top, relaxed chinos, suede loafers",
    "boxy cropped jacket, heavyweight tee, wide cargo pants, clean sneakers",
  ],
  feminino: [
    "oversized blazer over a slip dress, minimal gold jewelry, sunglasses",
    "fitted knit top, high-waist wide-leg tailored trousers, pointed flats",
    "cropped cardigan, long satin midi skirt, ballet flats",
    "oversized denim jacket, white tank top, straight jeans, chunky sneakers",
  ],
  infantil: [
    "soft cotton matching sets, clean sneakers, playful but tidy styling",
    "denim overalls, striped tees, canvas sneakers, relaxed and joyful",
  ],
  misto: [
    "relaxed tailoring and oversized knits, wide-leg trousers, minimal jewelry, sunglasses",
    "elevated basics: boxy tees, overshirts, straight jeans, loafers and clean sneakers",
    "quiet luxury: soft knits, tailored trousers, long coats, neutral leather accessories",
  ],
};

// Roupa de treino de campanha: preto e neutros com atitude (óculos, boné, meião), nunca conjunto pastel igual.
const LOOKS_FITNESS: Record<Exclude<Publico, "infantil">, string[]> = {
  feminino: [
    "black high-waist leggings, cropped sports top, sunglasses, chunky trainers",
    "oversized washed tee over biker shorts, high socks, trainers, cap",
    "black sports bra and flared leggings, light zip jacket open, sneakers",
  ],
  masculino: [
    "black compression tee, loose shorts over leggings, running shoes, cap",
    "oversized washed tee, tapered joggers, sunglasses, trainers",
  ],
  misto: ["black and neutral training pieces, each person different, sunglasses or a cap, trainers"],
};

// Enquadramento sempre perto: corpo inteiro só quando a pessoa ocupa a altura toda.
const POSES_SOZINHO = [
  "walking toward the camera mid-stride, clothes in motion, filling the frame height",
  "seated on a low stool, elbows on knees, leaning toward the camera, from the knees up",
  "crouching low, one knee down, looking up past the camera, filling the frame height",
  "caught turning, looking back over the shoulder, from the thighs up",
  "leaning back on the wall, one leg bent, hands in pockets, from the thighs up",
  "holding a plain unbranded paper shopping bag, looking at the camera, standing, from the knees up",
];
// Movimento de verdade (corrida, alongamento esticado, salto), como nas campanhas de treino.
const POSES_SOZINHO_FITNESS = [
  "sprinting mid-stride toward the camera, arms pumping, both feet almost off the ground",
  "deep side stretch fully extended across the frame, one arm reaching over the head, focused",
  "mid-jump in an explosive squat jump, hair and clothes in motion",
  "catching breath after training, hands on hips, sweat, intense look at the camera, from the thighs up",
];
const POSES_DUPLA = [
  "back to back, both looking at the camera, from the thighs up",
  "one seated on a low block, the other standing behind, hand on their shoulder, from the knees up",
  "walking side by side mid-conversation, one laughing, from the knees up",
  "one close to the camera, the other a step behind and softly out of focus",
];
const POSES_DUPLA_FITNESS = [
  "running side by side mid-stride toward the camera, one slightly ahead",
  "one mid-stretch on the floor, the other standing over them laughing, after training",
];
// Grupo: gente de verdade junta (contato, conversa, alturas diferentes), nunca enfileirada.
const POSES_TRIO = [
  "laughing together, one with an arm around another, different heights, from the knees up",
  "one seated on a low block in front, two leaning in behind, close and relaxed, from the knees up",
  "a tight group, shoulders touching, one turned to another mid-talk, from the thighs up",
];
const POSES_INFANTIL = [
  "A child jumping mid-air with a parent laughing beside, filling the frame height",
  "A child on a parent's shoulders, both smiling, from the knees up",
  "A child and a parent walking hand in hand toward the camera, from the knees up",
];

// "Metade livre" fazia a IA dividir a imagem num painel liso: aqui o fundo é
// um só e continua até a outra borda (é ali que entra o título).
const ONDE: Record<LadoDaFoto, string> = {
  direita: "on the right; the same lit background continues unbroken to the left edge",
  esquerda: "on the left; the same lit background continues unbroken to the right edge",
  centro: "centered, one seamless backdrop all around (no edge or seam)",
  pontas: "one at each far edge; the same backdrop stays clear in the wide center",
};

/*
  Direção de arte que vale para toda capa. Nasceu de uma capa ruim (trio de
  clones enfileirado, pequeno no quadro, metade da foto parede chapada com
  emenda, bloco cortado na borda, sombra sem origem, luz chapada): ver
  velo/06 Decisões/Imagem do tema gerada por IA.md.
*/
export const DIRECAO_DE_ARTE =
  "People fill most of the frame height, heads in the top third. Each wears a different outfit. Hard light, real shadows. A real ad campaign, never stock or catalogue.";

const QUANTOS = { 1: "One model", 2: "Two models", 3: "Three models" } as const;

function publicoDaFoto(nicho: string): Publico {
  const pessoas = modelosDaFoto(nicho);
  if (pessoas === "male models") return "masculino";
  if (pessoas === "female models") return "feminino";
  if (pessoas.startsWith("child")) return "infantil";
  return "misto";
}

const ehFitness = (nicho: string) => /fitness|academia|treino|esportiv|yoga|crossfit|corrida|activewear/i.test(nicho);

/** Limite do campo `scene` em generate-store-banner (passou disso, a função recusa). */
export const LIMITE_DA_CENA = 600;

export type CenaDaCapa = {
  texto: string;
  pessoas: 1 | 2 | 3;
  pose: string;
  cenario: string;
  /** Estilo criativo da loja: o mesmo cenário, luz e look valem para todas as imagens dela. */
  estilo: { nome: string; cenario: string; look: string; /** Quem aparece nos detalhes ("male model"), para não perder o público da loja. */ modelo: string };
};

const MODELO_DO_DETALHE: Record<Publico, string> = {
  masculino: "male model",
  feminino: "female model",
  infantil: "child model",
  misto: "model",
};

/*
  Fotos do modelo solar (27/11/2026). Ele usava a capa "cheia", com os cenários de rua do modelo de
  esporte, e o dono viu "pela segunda ou terceira vez a mesma foto com o mesmo fundo" (rua molhada à
  noite). A referência dele é clara, quente e de verão: estúdio bege com formas redondas, lago ou
  praia com sol, conjuntos coloridos e gente sorrindo. Luz clara e macia no lugar da luz dura.
*/
const CENARIOS_DO_SOLAR = [
  { nome: "Estúdio bege com formas redondas", cena: "Warm beige seamless studio with large soft rounded shapes in a slightly deeper beige behind, bright soft daylight, gentle real shadows." },
  { nome: "Lago com sol de fim de tarde", cena: "Calm lake shore at golden hour, warm low sun, lush green trees behind, glowing skin, natural light." },
  { nome: "Terraço claro com piscina", cena: "Sunny white terrace by a pool, clear blue water, bright summer daylight, soft shadows, airy and clean." },
  { nome: "Praia de manhã", cena: "Light sand beach in the early morning, pale clear sky, soft warm sun, gentle sea in the distance." },
  { nome: "Fundo claro na cor da loja", cena: "Seamless backdrop in a soft light tint of the store's main color, bright even studio light, soft floor shadow." },
];
const LOOKS_DO_SOLAR: Record<Exclude<Publico, "infantil">, string[]> = {
  feminino: [
    "matching seamless set in a warm color: crop top and high-waist leggings, white sneakers",
    "fitted one-piece bodysuit with contrast piping, flared leggings, clean sneakers",
    "ribbed crop top and biker shorts in a soft color, hair tied back, minimal gold jewelry",
  ],
  masculino: ["fitted tee and training shorts in one soft color, clean running shoes", "light zip jacket over a tank top, tapered joggers, white sneakers"],
  misto: ["matching colored training sets, each person in a different tone, clean white sneakers"],
};
const POSES_DO_SOLAR = [
  "smiling, seated on a low step with one knee up, relaxed, from the knees up",
  "walking toward the camera laughing, hair in motion, filling the frame height",
  "standing with one hand on the hip, confident warm smile, from the thighs up",
  "stretching one arm overhead, relaxed and smiling, from the thighs up",
];
const POSE_NAS_PONTAS = "the left one cropped at the waist, the right one from the knees up";
const DIRECAO_DO_SOLAR =
  "People fill the frame height, each in a different outfit. Bright warm light, soft real shadows. Joyful summer campaign, never stock or catalogue.";

/*
  Fotos próprias dos quatro modelos novos (27/11/2026), pela mesma razão do solar: cada modelo com
  os seus cenários, para duas lojas de modelos diferentes nunca saírem com a mesma foto.
*/
type FotosDoModelo = {
  cenarios: { nome: string; cena: string }[];
  direcao: string;
  looks?: Record<Exclude<Publico, "infantil">, string[]>;
  poses?: string[];
  /**
   * Quantas pessoas a capa pode ter. 27/11/2026: o dono achou ruim a capa do cuidado com três
   * pessoas abraçadas ("fotos assim com 3 pessoas se segurando não é muito bom"); nos modelos com
   * fotos próprias, no máximo duas, e o cuidado só uma, com o corpo em foco.
   */
  pessoas: (1 | 2)[];
};
const FOTOS_DO_MODELO: Partial<Record<ModeloDaVitrine, FotosDoModelo>> = {
  solar: { cenarios: CENARIOS_DO_SOLAR, direcao: DIRECAO_DO_SOLAR, looks: LOOKS_DO_SOLAR, poses: POSES_DO_SOLAR, pessoas: [1, 2] },
  // Aconchegante (27/11/2026, refeito): a 1ª versão (jardim, três pessoas abraçadas) escondia os
  // rostos atrás do topo de vidro. A referência do dono é uma pessoa só, de estúdio, com o recorte
  // no corpo (dos ombros às coxas, rosto fora do quadro): a peça é a protagonista e o topo nunca
  // cobre um rosto.
  cuidado: {
    cenarios: [
      { nome: "Estúdio verde-escuro", cena: "Deep forest-green seamless studio, soft side light, subtle floor shadow." },
      { nome: "Estúdio cinza quente", cena: "Warm grey seamless studio, soft diffused side light, calm." },
      { nome: "Estúdio areia", cena: "Warm sand seamless studio, soft side light, gentle shadow." },
    ],
    direcao:
      "One person, cropped on the body so the fit fills the frame; nothing above the shoulders at the top. Soft studio light, real skin. Calm activewear campaign, never stock or catalogue.",
    looks: {
      feminino: ["black high-waist leggings with side pockets and a matching sports bra", "deep green seamless leggings and a long-line sports bra", "navy flared leggings and a fitted cropped tank"],
      masculino: ["black training shorts over tights and a fitted tank", "dark joggers and a fitted long-sleeve training top"],
      misto: ["black high-waist leggings and a matching fitted top"],
    },
    poses: [
      "seen from behind, shoulder blades to mid-thigh, hands in the leggings pockets, face out of frame",
      "three-quarter back view, neck to knees, one hand on the waistband, face out of frame",
      "side profile, chest to knees, mid-stride, face out of frame",
      "front view, collarbones to mid-thigh, arms relaxed, face out of frame",
    ],
    pessoas: [1],
  },
  // Cheia de energia: fundo de cor forte, sol duro, folhagem, muita atitude.
  vibrante: {
    cenarios: [
      { nome: "Fundo de cor forte com luz dura", cena: "Seamless backdrop in a saturated warm color (orange, cobalt or terracotta), hard direct light, crisp shadow." },
      { nome: "Oliveiras ao sol", cena: "Outdoor olive trees and dry grass, strong late sun, warm glow, wind in the hair." },
      { nome: "Quadra com tela", cena: "Outdoor court with a chain-link fence, bright midday sun, sharp shadows, punchy color." },
    ],
    direcao: "People fill most of the frame height, each in a different outfit. Hard light, real shadows, saturated color. Energetic real campaign, never stock or catalogue.",
    pessoas: [1, 2],
  },
  // Acolhedora: café, dourado e creme, luz quente de contorno.
  terra: {
    cenarios: [
      { nome: "Estúdio café com luz dourada", cena: "Warm coffee-brown studio, golden rim light from behind, rich soft shadows, glowing skin." },
      { nome: "Campo dourado no fim da tarde", cena: "Golden field at sunset, low warm sun behind, soft haze, gentle lens glow." },
      { nome: "Parede de barro ao sol", cena: "Warm terracotta clay wall, late golden sun, soft long shadows, earthy palette." },
    ],
    direcao: "People fill most of the frame height, each in a different outfit. Warm golden light, soft real shadows. Cozy rich campaign, never stock or catalogue.",
    pessoas: [1, 2],
  },
  /*
    Elegante (04/12/2026). Usava os cenários genéricos de campanha esportiva e uma loja verde e creme
    saiu numa rua molhada à noite, com luzes de semáforo verde-água e laranja desfocadas atrás de roupa
    de alfaiataria: o fundo brigava com a roupa. Aqui o fundo é pensado como direção de moda: tom sobre
    tom com a roupa e a paleta (creme, pedra, madeira, um tom suave da cor da loja), luz natural macia
    com direção, arquitetura calma e nada que dispute o olhar (luz colorida, neon, trânsito, bokeh).
  */
  elegante: {
    cenarios: [
      { nome: "Galeria de pedra clara", cena: "Quiet gallery in warm off-white plaster and pale stone, side window light, soft shadows." },
      { nome: "Estúdio tom sobre tom", cena: "Seamless studio in a muted tone that echoes the outfits, soft side light." },
      { nome: "Fachada clássica no fim da tarde", cena: "Classic limestone facade, warm late-afternoon light, soft shadows, quiet street." },
      { nome: "Pátio com sebes e pedra", cena: "Courtyard with clipped hedges and pale stone, soft overcast light." },
      { nome: "Sala com madeira e linho", cena: "Calm room with warm wood and linen curtains, soft window light." },
    ],
    direcao:
      "Backdrop tone-on-tone with the outfits; no neon or colored lights. Soft directional light. Elegant fashion campaign, never stock or catalogue.",
    poses: [
      "standing, one hand in a pocket, calm gaze, from the knees up",
      "walking past the camera, looking aside, from the thighs up",
      "seated upright on a low ledge, legs crossed, from the knees up",
      "leaning one shoulder on the wall, from the thighs up",
    ],
    pessoas: [1, 2],
  },
  // Minimalista: escuro, concreto, uma luz só, quase sem cor.
  grafite: {
    cenarios: [
      { nome: "Galpão escuro com uma luz", cena: "Dark industrial space, raw concrete, one hard spotlight from above, deep shadows, almost monochrome." },
      { nome: "Escada de concreto em dia nublado", cena: "Grey concrete urban stairs, overcast cool light, muted tones, clean lines." },
      { nome: "Estúdio preto com névoa", cena: "Black studio with light haze, a single hard top light, graphic silhouette, monochrome." },
    ],
    direcao: "People fill most of the frame height, each in a different outfit. One hard light, deep real shadows, muted color. Minimal real campaign, never stock or catalogue.",
    pessoas: [1],
  },
};

/** Cena completa pedida à IA. Sempre cabe em LIMITE_DA_CENA. */
export function cenaDaCapa(dados: { capa: VariacaoDaCapa; lado: LadoDaFoto; nicho: string; semente: number; modelo?: ModeloDaVitrine }): CenaDaCapa {
  const s = dados.semente;
  const capa = dadosDaCapa(dados.capa);
  const publico = publicoDaFoto(dados.nicho);
  const fitness = ehFitness(dados.nicho) && publico !== "infantil";
  // Modelos com fotos próprias (solar e os quatro de 27/11): cenários, luz e, às vezes, looks e poses deles.
  const doModelo = publico !== "infantil" && dados.modelo ? FOTOS_DO_MODELO[dados.modelo] ?? null : null;
  const { cena: cenario, nome: nomeDoCenario } = escolher(doModelo ? doModelo.cenarios : capa.cenarios, s, 0x5ce1);
  const nasPontas = !!doModelo && dados.lado === "pontas";
  const pessoas = publico === "infantil" || nasPontas ? 2 : escolher<1 | 2 | 3>(doModelo ? doModelo.pessoas : capa.pessoas, s, 0xc0);
  const lista =
    publico === "infantil"
      ? POSES_INFANTIL
      : doModelo?.poses && pessoas === 1
        ? doModelo.poses
        : pessoas === 1
          ? fitness ? POSES_SOZINHO_FITNESS : POSES_SOZINHO
          : pessoas === 2
            ? fitness ? POSES_DUPLA_FITNESS : POSES_DUPLA
            : POSES_TRIO;
  const pose = nasPontas ? POSE_NAS_PONTAS : escolher(lista, s, 0x905e);
  const quem = publico === "infantil" ? pose : `${QUANTOS[pessoas]}, ${pose}`;
  // Looks próprios só quando a loja é do segmento do modelo (o solar e o cuidado são de loja fitness).
  const looks = doModelo?.looks && fitness ? doModelo.looks[publico as Exclude<Publico, "infantil">] : fitness ? LOOKS_FITNESS[publico as Exclude<Publico, "infantil">] : LOOKS[publico];
  const look = escolher(looks, s, 0x10c5);
  // Paleta como acento (fundo ou uma peça): todo mundo na cor da loja virava foto de catálogo.
  // Preto e branco fica sem cor nenhuma: com "acento" a IA pintava uma faixa lilás no top (27/11/2026).
  // 04/12/2026: a cor da loja aparece na roupa e no fundo, que combinam entre si; nunca como filtro.
  const cor = /^Black-and-white/.test(cenario) ? "no color anywhere" : "outfits and backdrop in one palette, no tint";
  const texto = `${cenario} ${quem}, ${ONDE[dados.lado]}. Styling: ${look}; ${cor}. ${doModelo ? doModelo.direcao : DIRECAO_DE_ARTE}`;
  return { texto: texto.slice(0, LIMITE_DA_CENA), pessoas, pose, cenario, estilo: { nome: nomeDoCenario, cenario, look, modelo: MODELO_DO_DETALHE[publico] } };
}

/*
  Imagens pequenas da loja (cards de categoria e atalhos), no mesmo estilo
  criativo da capa: mesmo cenário, luz, paleta e look, como fotos da mesma
  campanha. São recortes fechados (a peça em foco, rosto fora), não outra capa.
*/
export const DIRECAO_DOS_DETALHES =
  "One single real photograph (never a web page, screenshot, mockup or collage). Same campaign, light and palette as the store hero. Tight editorial crop, the piece in sharp focus, real fabric texture, directional light, real shadows.";

/*
  Peça de cada categoria em inglês: o nome em português entre aspas fazia a IA
  desenhar uma página de loja com menu e texto inventados. A categoria nunca vai
  escrita na cena. `parte` = onde fica o recorte.
*/
type Parte = "pes" | "acessorio" | "cima" | "baixo" | "inteira";
const PECAS: [RegExp, string, Parte][] = [
  [/t[eê]nis|sneaker/i, "sneakers", "pes"],
  [/sand[aá]li/i, "sandals", "pes"],
  [/bota/i, "boots", "pes"],
  [/chinel/i, "slides", "pes"],
  [/mocassi/i, "loafers", "pes"],
  [/sapat|cal[cç]ad/i, "shoes", "pes"],
  [/bols/i, "bag", "acessorio"],
  [/bon[eé]/i, "cap", "acessorio"],
  [/chap[eé]u/i, "hat", "acessorio"],
  [/[oó]culos/i, "sunglasses", "acessorio"],
  [/rel[oó]gio/i, "watch", "acessorio"],
  [/cint/i, "belt", "acessorio"],
  [/colar/i, "necklace", "acessorio"],
  [/brinc/i, "earrings", "acessorio"],
  [/pulseir/i, "bracelet", "acessorio"],
  [/anel|an[eé]is/i, "rings", "acessorio"],
  [/carteir/i, "wallet", "acessorio"],
  [/mochil/i, "backpack", "acessorio"],
  [/len[cç]o/i, "scarf", "acessorio"],
  [/acess[oó]rio/i, "accessories", "acessorio"],
  [/camiset/i, "t-shirt", "cima"],
  [/camis/i, "shirt", "cima"],
  [/regat/i, "tank top", "cima"],
  [/blus/i, "blouse", "cima"],
  [/blazer/i, "blazer", "cima"],
  [/jaquet/i, "jacket", "cima"],
  [/casac/i, "coat", "cima"],
  [/moletom/i, "sweatshirt", "cima"],
  [/su[eé]ter|tric[oô]|tricot/i, "knit sweater", "cima"],
  [/cropped|\btops?\b/i, "top", "cima"],
  [/jeans/i, "jeans", "baixo"],
  [/cal[cç]a/i, "trousers", "baixo"],
  [/bermud|shorts?\b/i, "shorts", "baixo"],
  [/saia/i, "skirt", "baixo"],
  [/legging/i, "leggings", "baixo"],
  [/vestid/i, "dress", "inteira"],
  [/macac/i, "jumpsuit", "inteira"],
  [/terno|conjunto/i, "matching set", "inteira"],
  [/biqu[ií]ni|mai[oô]|praia/i, "swimwear", "inteira"],
  [/pijam/i, "pajamas", "inteira"],
];

/** Peça (em inglês) e recorte da foto de uma categoria; sem par conhecido, uma peça do próprio look. */
export function pecaDaCategoria(categoria: string): { peca: string; parte: Parte } {
  const achada = PECAS.find(([re]) => re.test(categoria));
  return achada ? { peca: achada[1], parte: achada[2] } : { peca: "the key piece of the look", parte: "inteira" };
}

function cenaDoDetalhe(estilo: CenaDaCapa["estilo"], tema: string, styling = estilo.look): string {
  const texto = `${estilo.cenario} ${tema}. Styling: ${styling}. ${DIRECAO_DOS_DETALHES}`;
  return texto.slice(0, LIMITE_DA_CENA);
}

/** Cena da foto de um card de categoria, no estilo criativo da loja. */
export function cenaDaCategoria(estilo: CenaDaCapa["estilo"], categoria: string): string {
  const { peca, parte } = pecaDaCategoria(categoria);
  const quem = `one ${estilo.modelo}`;
  const tema: Record<Parte, string> = {
    pes: `Low close crop at ground level of ${quem}'s feet and lower legs wearing ${peca}, mid-step`,
    acessorio: `Close detail of the ${peca} worn or held by ${quem}, face out of frame`,
    cima: `Close crop of ${quem} from the shoulders to the hips, the ${peca} as the hero piece, fully visible with nothing covering it, face out of frame`,
    baixo: `Crop of ${quem} from the waist to the shoes, the ${peca} as the hero piece, fully visible`,
    inteira: `Crop of ${quem} from the shoulders to the knees, the ${peca} as the hero piece, face out of frame`,
  };
  // A peça manda no styling: com o look da capa (mesmo citado de leve) a IA vestia o blazer por cima da camisa.
  // O estilo continua no cenário, na luz e na paleta.
  const camada = parte === "cima" && !/blazer|jacket|coat/.test(peca) ? ", no jacket or layer over it" : "";
  return cenaDoDetalhe(estilo, tema[parte], `the ${peca} as the main garment${camada}, simple pieces around it`);
}

/** Cenas dos atalhos 1 (produtos) e 2 (contato); o atalho 0 usa a própria capa. */
export function cenasDosAtalhos(estilo: CenaDaCapa["estilo"]): [string, string] {
  return [
    cenaDoDetalhe(estilo, `Close crop of one ${estilo.modelo} from the chest to the knees, hands adjusting the outfit, face out of frame`),
    cenaDoDetalhe(estilo, `One ${estilo.modelo} from the waist up, walking and laughing, caught mid-step, relaxed and warm`),
  ];
}

type FotosDaLoja = {
  capa: string | null;
  itens: { titulo: string; categoria?: string | null; imagem: string | null }[];
  fotos?: { categorias?: Record<string, string>; atalhos?: (string | null)[] };
};

/** Foto do card de categoria: a de um produto real da categoria ou a gerada no estilo da loja. */
export function fotoDaCategoria(dados: FotosDaLoja, categoria: string): { src: string | null; gerada: boolean } {
  const real = dados.itens.find((i) => (i.categoria || categoriaDoProduto(i.titulo)) === categoria && i.imagem)?.imagem ?? null;
  if (real) return { src: real, gerada: false };
  const gerada = dados.fotos?.categorias?.[categoria] ?? null;
  return { src: gerada, gerada: !!gerada };
}

/** Foto do atalho i: 0 = capa; 1 e 2 = as geradas no estilo da loja ou, sem elas, a de um produto. */
export function fotoDoAtalho(dados: FotosDaLoja, i: number): { src: string | null; produto: boolean } {
  if (i === 0) return { src: dados.capa, produto: false };
  const gerada = dados.fotos?.atalhos?.[i] ?? null;
  if (gerada) return { src: gerada, produto: false };
  const produto = dados.itens[i - 1]?.imagem ?? null;
  return { src: produto, produto: !!produto };
}

/* ----- Categorias e menu da loja de moda ----- */

/** Palavras estrangeiras comuns na moda que fazem plural só com "s". */
const PLURAL_COM_S = /^(blazer|short|top|cropped|legging|jogger|kit|body|tricot|polo|look|baby ?look|trench)$/i;

/** "camisa de linho" → "Camisas"; "Blazer azul" → "Blazers"; "Calção" → "Calções". */
export function categoriaDoProduto(titulo: string): string | null {
  const palavra = titulo.trim().split(/\s+/)[0]?.replace(/[^\p{L}-]/gu, "") ?? "";
  if (palavra.length < 3) return null;
  const base = palavra.charAt(0).toUpperCase() + palavra.slice(1).toLowerCase();
  if (/s$/i.test(base)) return base;
  if (/ão$/i.test(base)) return base.replace(/ão$/i, "ões");
  if (/[aeiouáéíóú]$/i.test(base) || PLURAL_COM_S.test(base)) return `${base}s`;
  if (/m$/i.test(base)) return base.replace(/m$/i, "ns");
  return base;
}

/** Categorias da loja: as do catálogo ou, para itens da pessoa, a primeira palavra no plural. */
export function categoriasDosItens(itens: { titulo: string; categoria?: string | null }[], limite = 7): string[] {
  const todas = itens.map((i) => i.categoria || categoriaDoProduto(i.titulo)).filter((c): c is string => !!c);
  return [...new Set(todas)].slice(0, limite);
}

/** Menu da loja de moda: "Todos os produtos" e as categorias (ou o menu padrão, sem categoria). */
export function menuDaLojaDeModa(categorias: string[], padrao: string[]): string[] {
  return categorias.length > 0 ? ["Todos os produtos", ...categorias.slice(0, 7)] : padrao;
}

/*
  Campo \`people\` do pedido da capa, sempre com o MESMO número da cena. Antes ia
  "models (men and women)" no plural, sem número: a cena pedia "One model" e a
  IA enchia o quadro (capa da "modok" com 5–6 pessoas, 26/11/2026).
*/
const NUMEROS = { 1: "one", 2: "two", 3: "three" } as const;
export function pessoasDaCapa(cena: Pick<CenaDaCapa, "pessoas" | "estilo">, nicho: string): string {
  const todos = modelosDaFoto(nicho);
  if (todos.startsWith("child")) return "exactly one child and one parent (nobody else)";
  const quem = cena.pessoas === 1 ? cena.estilo.modelo : todos.replace(" (men and women)", "");
  return `exactly ${NUMEROS[cena.pessoas]} ${quem} (nobody else)`;
}

