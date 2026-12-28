/**
 * Marca de outra empresa no título do anúncio.
 *
 * "Carregador iPhone Turbo 40w Agold" parece um produto da Apple, e o Mercado
 * Livre pede nota fiscal de originalidade. A marca do aparelho com que o
 * produto funciona vai para o fim: "Carregador Turbo 40w Agold Compatível iPhone".
 *
 * A marca real do produto (Caixa De Som Jbl Go 4, Câmera Xiaomi C201) fica onde
 * está. Na dúvida o texto não muda, e nada aqui impede de publicar.
 * Puro, sem dependências: usado pela tela e pelas funções.
 */

export const MAX_TITULO = 60;

/** Regra única colada nos prompts de toda IA que escreve título. */
export const REGRA_MARCA_NO_TITULO =
  `Nunca comece o título com a marca de outra empresa (iPhone, Apple, Samsung, Xiaomi, Motorola, JBL, PlayStation, Starlink e outras) quando ela for só o aparelho com que o produto funciona. Mantenha a marca real do produto e, quando precisar citar o aparelho, escreva no fim do título, assim: "Compatível iPhone". Exemplo: "Carregador Turbo Agold 40w Tipo C Compatível iPhone", e não "Carregador iPhone Turbo 40w Agold". Se a marca é a do próprio produto, como em "Caixa De Som Jbl Go 4", mantenha. Não cite marca que não esteja nos dados do produto.`;

const limpar = (palavra: string) =>
  palavra.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Aparelhos: o catálogo vende acessórios para eles, nunca eles. */
const APARELHO = /^(iphones?|ipads?|macbooks?|airpods?|ps[345](e[345])?|playstation|xbox|starlink)$/;
/** Fabricantes: podem ser a marca real do produto; quem decide é o título do catálogo. */
const FABRICANTE = /^(apple|samsung|galaxy|xiaomi|redmi|poco|motorola|jbl|sony|lg|huawei|realme|nintendo|gopro)$/;
/** O que acompanha o nome do aparelho e vai junto com ele. */
const MODELO = /^(pro|max|plus|mini|ultra|air|se|x|xr|xs|tab|pad|note|gen|series|v[1-4]|[4-9]|1[0-8]|[asgm]\d{1,2}|(s\d{1,2}){2,})$/;
/** Geração 1 a 3 só conta colada no modelo ("Gen 3", "Pad 2"): "3 em 1" fica fora. */
const PEDE_NUMERO = /^(gen|pad|tab|note|series|pro|air|airpods)$/;
const OUTRO_APARELHO = /^(android|pc|mac|win|windows|outros)$/;
const LIGACAO = /^(para|p|pra|compativel|compativeis|com|c)$/;
/** "P/ iPhone" e "C iPhone" ligam; o C de "Tipo C" é do produto. */
const liga = (limpas: string[], i: number) =>
  LIGACAO.test(limpas[i]) && !(limpas[i] === "c" && /^(tipo|usb)$/.test(limpas[i - 1] ?? ""));
/** Entre a ligação e a marca: "para celular Samsung", "compatível smart tv LG". */
const GENERICO = /^(celular|celulares|smart|tv|tablet|notebook|relogio|smartwatch|controle|controles|google)$/;
const SOLTA_NO_FIM = /^(de|da|do|das|dos|com|sem|para|pra|e|em)?$/;
const UNIDADE = /^(metros?|m|cm|mm|pecas?|pcs|un|unidades?|em|w|v|cores|cabos?|saidas?|portas?)$/;

const ehMarca = (p: string) => APARELHO.test(p) || FABRICANTE.test(p);

/** No título do catálogo, a marca aparece só como compatibilidade? */
const soCompatibilidade = (marca: string, original: string[]): boolean => {
  const onde = original.flatMap((p, i) => (p === marca ? [i] : []));
  return onde.length > 0 && onde.every((i) => {
    let j = i - 1;
    while (j >= 0 && (GENERICO.test(original[j]) || ehMarca(original[j]) || MODELO.test(original[j]))) j--;
    return j >= 0 && liga(original, j);
  });
};

/** Palavras de cada marca famosa que também aparece só como "funciona com". */
const FAMOSAS: Record<string, string[]> = {
  apple: ["apple"], samsung: ["samsung", "galaxy"], xiaomi: ["xiaomi", "redmi", "poco"], redmi: ["redmi"],
  motorola: ["motorola"], jbl: ["jbl"], sony: ["sony"], lg: ["lg"], realme: ["realme"],
};

/**
 * A marca pode ir para a ficha do anúncio? Marca famosa só quando o título a
 * traz como marca do produto: "Para iPhone" não faz do carregador um Apple.
 * As demais marcas passam direto.
 */
export const podeSerMarcaDoProduto = (marca: string, titulo: string): boolean => {
  const nomes = FAMOSAS[limpar(marca)];
  if (!nomes) return true;
  const palavras = titulo.split(/[\s/]+/).map(limpar);
  return nomes.some((nome) => palavras.includes(nome) && !soCompatibilidade(nome, palavras));
};

/** Marcas citadas na sugestão que não existem no produto: a IA inventou. */
export const marcasInventadas = (sugestao: string, original: string): string[] => {
  const doOriginal = new Set(original.split(/[\s/]+/).map(limpar));
  return sugestao.split(/[\s/]+/).map(limpar).filter((p) => ehMarca(p) && !doOriginal.has(p));
};

const semSobrasNoFim = (palavras: string[]) => {
  const saida = [...palavras];
  while (saida.length && SOLTA_NO_FIM.test(limpar(saida[saida.length - 1]))) saida.pop();
  if (saida.length) saida[saida.length - 1] = saida[saida.length - 1].replace(/[,;:/-]+$/, "");
  return saida;
};

/**
 * Leva a marca do aparelho compatível para o fim do título.
 * `original` é o título do catálogo: é ele que diz qual é a marca real.
 */
export const organizarMarcaNoTitulo = (titulo: string, original: string = titulo): string => {
  const palavras = titulo.trim().split(/\s+/).filter(Boolean);
  const limpas = palavras.map(limpar);
  const doOriginal = original.trim().split(/\s+/).map(limpar);
  const deTerceiro = (p: string) =>
    APARELHO.test(p) || (FABRICANTE.test(p) && soCompatibilidade(p, doOriginal));

  const inicio = limpas.findIndex(deTerceiro);
  if (inicio < 0) return titulo;

  let fim = inicio + 1;
  while (fim < palavras.length) {
    const p = limpas[fim];
    const continua = deTerceiro(p) || OUTRO_APARELHO.test(p) ||
      ((MODELO.test(p) || (/^[1-3]$/.test(p) && PEDE_NUMERO.test(limpas[fim - 1]))) && !UNIDADE.test(limpas[fim + 1] ?? ""));
    const ligaDois = p === "e" && fim + 1 < palavras.length &&
      (deTerceiro(limpas[fim + 1]) || OUTRO_APARELHO.test(limpas[fim + 1]));
    if (!continua && !ligaDois) break;
    fim++;
  }

  let antes = inicio;
  while (antes > 0 && liga(limpas, antes - 1)) antes--;

  const noComeco = inicio <= 2;
  if (!noComeco) {
    // Já diz que é compatível, ou faz parte de uma lista ("celular e iPhone").
    if (limpas.slice(0, inicio).some((p) => p.startsWith("compative"))) return titulo;
    if (antes === inicio && (GENERICO.test(limpas[inicio - 1]) || /^(e|ou|android|pc)$/.test(limpas[inicio - 1]))) return titulo;
  }

  const aparelho = palavras.slice(inicio, fim).join(" ").replace(/[,;:/-]+$/, "");
  let corpo = semSobrasNoFim([...palavras.slice(0, antes), ...palavras.slice(fim)]);
  if (corpo.length === 0) return titulo;

  const montar = (ligacao: string) => `${corpo.join(" ")} ${ligacao} ${aparelho}`;
  if (montar("Compatível").length <= MAX_TITULO) return montar("Compatível");
  if (montar("Para").length <= MAX_TITULO) return montar("Para");
  if (!noComeco) return titulo;

  // No começo ela precisa sair: abre espaço tirando detalhes do fim, nunca
  // palavra com número (modelo, potência, medida) nem marca.
  while (montar("Compatível").length > MAX_TITULO) {
    let i = corpo.length - 1;
    while (i > 1 && (/\d/.test(corpo[i]) || ehMarca(limpar(corpo[i])))) i--;
    if (i <= 1) return titulo;
    corpo = semSobrasNoFim([...corpo.slice(0, i), ...corpo.slice(i + 1)]);
    if (corpo.length < 2) return titulo;
  }
  return montar("Compatível");
};
