/*
  Catálogo dos modelos que o Tilo usa para montar a loja na tela do editor
  (AtlasEditorAoVivo). Cada modelo diz o que dá para personalizar; a montagem
  primeiro desenha o modelo "puro" (cinza, textos de exemplo) e depois troca
  cada ponto pelas escolhas e produtos da pessoa.

  Por enquanto há um modelo, a "Vitrine editorial": topo com a marca no centro,
  capa grande com foto, grade de novidades com abas por categoria e um mosaico
  de destaques. Layout no estilo de lojas de moda; nenhum texto, foto ou marca
  de terceiros.

  Ainda não é um template do editor de lojas (loja-1/loja-2 em
  GeneratedStoreEditorPage): a loja gravada continua usando aqueles. Virar
  "loja-3" de verdade é o próximo passo (ver velo/Próximos passos.md).
*/

import type { TipoDeLoja } from "@/lib/briefingDaLoja";

export type PontoPersonalizavel =
  | "logo"
  | "nome"
  | "fonte"
  | "cores"
  | "menu"
  | "capa"
  | "chamada"
  | "produtos"
  | "precos"
  | "categorias"
  | "destaques";

export type ModeloDeLoja = {
  id: string;
  nome: string;
  descricao: string;
  /** Tipos de loja em que o modelo funciona bem. */
  paraTipos: TipoDeLoja[];
  /** Seções na ordem em que aparecem. */
  secoes: { id: string; nome: string }[];
  personalizaveis: { ponto: PontoPersonalizavel; onde: string }[];
  /** Quantos produtos a grade mostra. */
  produtosNaGrade: number;
};

export const VITRINE_EDITORIAL: ModeloDeLoja = {
  id: "vitrine-editorial",
  nome: "Vitrine editorial",
  descricao: "Capa grande com foto, grade de novidades por categoria e mosaico de destaques. Feito para moda, casa e produtos com foto bonita.",
  paraTipos: ["fisico", "infoproduto", "curso", "servico", "jogo"],
  secoes: [
    { id: "topo", nome: "Topo" },
    { id: "capa", nome: "Capa" },
    { id: "novidades", nome: "Novidades" },
    { id: "destaques", nome: "Destaques" },
  ],
  personalizaveis: [
    { ponto: "logo", onde: "Topo, no centro" },
    { ponto: "nome", onde: "Topo, ao lado da logo" },
    { ponto: "menu", onde: "Topo, à esquerda" },
    { ponto: "fonte", onde: "Títulos das seções" },
    { ponto: "cores", onde: "Preço e bloco azul do mosaico" },
    { ponto: "capa", onde: "Foto de fundo da capa" },
    { ponto: "chamada", onde: "Etiqueta, título e botão da capa" },
    { ponto: "categorias", onde: "Abas acima da grade" },
    { ponto: "produtos", onde: "Grade de novidades (foto, nome, categoria)" },
    { ponto: "precos", onde: "Abaixo do nome de cada produto" },
    { ponto: "destaques", onde: "Mosaico: capa, fotos dos produtos e a frase da loja" },
  ],
  produtosNaGrade: 8,
};

/**
 * Loja de roupa, calçado e acessório. Estrutura de loja de moda brasileira
 * (inspirada em lojas de moda fitness/atacado): aviso, topo escuro, capa larga,
 * categorias, chamada escura, duas vitrines de 4, atalhos com foto, avaliações
 * (só as de verdade), frase da marca, newsletter e rodapé. Nada de foto, texto
 * ou marca da loja de referência: tudo vem da pessoa.
 */
export const VITRINE_MODA: ModeloDeLoja = {
  id: "vitrine-moda",
  nome: "Vitrine moda",
  descricao: "Topo escuro, capa larga, categorias, duas vitrines de produtos, atalhos e rodapé completo. Para roupa, calçado e acessório.",
  paraTipos: ["fisico"],
  secoes: [
    { id: "topo", nome: "Aviso e topo" },
    { id: "capa", nome: "Capa" },
    { id: "categorias", nome: "Categorias" },
    { id: "chamada", nome: "Chamada" },
    { id: "novidades", nome: "Novidades" },
    { id: "essenciais", nome: "Essenciais" },
    { id: "atalhos", nome: "Atalhos" },
    { id: "avaliacoes", nome: "Avaliações" },
    { id: "frase", nome: "Frase da marca" },
    { id: "newsletter", nome: "Newsletter" },
    { id: "rodape", nome: "Rodapé" },
  ],
  personalizaveis: [
    { ponto: "logo", onde: "Topo, à esquerda" },
    { ponto: "nome", onde: "Topo, aviso, chamada, newsletter e rodapé" },
    { ponto: "menu", onde: "Topo" },
    { ponto: "cores", onde: "Tom do topo, da chamada, dos botões e do rodapé (um toque da cor, sem exagero)" },
    { ponto: "capa", onde: "Foto larga da capa" },
    { ponto: "chamada", onde: "Etiqueta, título e botão da capa; faixa escura" },
    { ponto: "categorias", onde: "Cartões de categoria (das categorias dos produtos)" },
    { ponto: "produtos", onde: "Novidades (4 primeiros) e Essenciais (4 seguintes)" },
    { ponto: "precos", onde: "Abaixo do nome de cada produto" },
    { ponto: "destaques", onde: "Três atalhos com foto" },
  ],
  produtosNaGrade: 8,
};

/**
 * Loja de variedades (05/12/2026): produto físico que não é moda (eletrônicos,
 * casa, acessórios), onde entra o catálogo da Velo. Estrutura de loja de
 * eletrônicos e lifestyle; capa feita com os produtos, sem imagem de IA.
 */
export const VITRINE_VARIEDADES: ModeloDeLoja = {
  id: "vitrine-variedades",
  nome: "Vitrine variedades",
  descricao: "Capa num cartão com o nome enorme e o produto em destaque, categorias em cartões, escolhidos com preço e banner duplo. Para eletrônicos, casa e acessórios.",
  paraTipos: ["fisico"],
  secoes: [
    { id: "topo", nome: "Topo" },
    { id: "capa", nome: "Capa" },
    { id: "categorias", nome: "Categorias" },
    { id: "escolhidos", nome: "Escolhidos" },
    { id: "banner", nome: "Banner" },
    { id: "rodape", nome: "Rodapé" },
  ],
  personalizaveis: [
    { ponto: "logo", onde: "Topo, à esquerda" },
    { ponto: "nome", onde: "Topo, capa (enorme) e rodapé" },
    { ponto: "menu", onde: "Topo" },
    { ponto: "fonte", onde: "Nome da capa e títulos" },
    { ponto: "cores", onde: "Degradê da capa, botões, fundo dos cartões e aba ativa" },
    { ponto: "capa", onde: "Produto principal recortado e mini cartão de produto" },
    { ponto: "categorias", onde: "Cartões de categoria (das categorias reais dos produtos)" },
    { ponto: "produtos", onde: "Escolhidos para você (até 7) e cartão de coleção" },
    { ponto: "precos", onde: "No recorte do canto de cada cartão" },
    { ponto: "destaques", onde: "Banner duplo: foto e frase da marca" },
  ],
  produtosNaGrade: 7,
};

/**
 * Segunda vitrine das lojas de variedades (05/12/2026): beleza, cuidado pessoal, casa,
 * bem-estar, pet e bebê (`ehLinhaLeve`). Estrutura de marca de cuidado pessoal: menu em
 * pílula, capa com pessoa e produto, cartões "[categoria]", missão, produtos e destaque.
 */
export const VITRINE_LEVE: ModeloDeLoja = {
  id: "vitrine-leve",
  nome: "Vitrine leve",
  descricao: "Capa com pessoa e produto, cartões de categoria, missão da marca, produtos e um produto em destaque. Para beleza, cuidado pessoal, casa e bem-estar.",
  paraTipos: ["fisico"],
  secoes: [
    { id: "topo", nome: "Topo" },
    { id: "capa", nome: "Capa" },
    { id: "categorias", nome: "Categorias" },
    { id: "missao", nome: "Missão" },
    { id: "produtos", nome: "Produtos" },
    { id: "destaque", nome: "Destaque" },
    { id: "rodape", nome: "Rodapé" },
  ],
  personalizaveis: [
    { ponto: "logo", onde: "Topo, à esquerda" },
    { ponto: "nome", onde: "Topo, missão e rodapé" },
    { ponto: "menu", onde: "Pílula no centro do topo" },
    { ponto: "fonte", onde: "Título da capa e títulos" },
    { ponto: "cores", onde: "Céu da capa sem foto" },
    { ponto: "capa", onde: "Foto de pessoa com produto (IA), cartão de categoria e cartão de vidro" },
    { ponto: "categorias", onde: "Cartões \"[categoria]\" com seta" },
    { ponto: "produtos", onde: "Grade de produtos (até 8)" },
    { ponto: "precos", onde: "Embaixo de cada produto" },
    { ponto: "destaques", onde: "Produto em destaque na faixa cinza" },
  ],
  produtosNaGrade: 8,
};

export const VITRINE_MINIMAL: ModeloDeLoja = {
  id: "vitrine-minimal",
  nome: "Vitrine minimalista",
  descricao: "Fundo claro, um produto grande na capa com o contador para trocar, categorias que filtram e grade de cartões cinza. Para lojas de produtos com marca minimalista ou elegante.",
  paraTipos: ["fisico"],
  secoes: [
    { id: "topo", nome: "Topo" },
    { id: "capa", nome: "Capa" },
    { id: "categorias", nome: "Categorias" },
    { id: "produtos", nome: "Produtos" },
    { id: "rodape", nome: "Rodapé" },
  ],
  personalizaveis: [
    { ponto: "logo", onde: "Topo, no centro" },
    { ponto: "nome", onde: "Topo e rodapé" },
    { ponto: "menu", onde: "Ícone de menu à esquerda" },
    { ponto: "fonte", onde: "Nome da loja e título da capa" },
    { ponto: "cores", onde: "Barra do título, botão de contorno, sacola e links do rodapé" },
    { ponto: "capa", onde: "Foto do próprio produto no fundo claro (sem IA), até 4 produtos" },
    { ponto: "categorias", onde: "Filtros em caixa alta com \"×\"" },
    { ponto: "produtos", onde: "Grade de 3 colunas (até 9)" },
    { ponto: "precos", onde: "Ao lado do nome, em cada cartão" },
  ],
  produtosNaGrade: 9,
};

export const MODELOS_DE_LOJA: ModeloDeLoja[] = [VITRINE_EDITORIAL, VITRINE_MODA, VITRINE_VARIEDADES, VITRINE_LEVE, VITRINE_MINIMAL];
