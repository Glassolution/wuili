// Ligação por VARIAÇÃO (18/12/2026). Regras puras, sem I/O.
//
// Na API da C7 muitas variações da Velo (cor, tamanho, quantidade) são produtos
// separados: "Seagate Expansion 1TB/2TB/4TB" (mesmo GTIN), "Árvore 15cm/25cm",
// "Cadeira Gamer AZUL/VERMELHO". Um produto da Velo passa a poder ficar ligado
// a VÁRIOS produtos da API, um por variação.
//
// Como liga (só sozinho se TUDO casar 1 para 1, sem disputa; senão vai para a
// tela de admin):
//  1. família: produtos da API com o mesmo GTIN, a mesma foto (nome do arquivo
//     ou conteúdo) ou o mesmo "nome-base" (nome sem os valores das variações);
//  2. cada variação real (sem as de faixa "Compra: Atacado…") casa com o
//     produto da família cujo nome contém o valor dela (1TB, 25cm, AZUL…). Se o
//     produto da API tem variações dentro dele, vale também a opção (SKU ou
//     valor), e aí o c7_variation_id vai junto;
//  3. um produto da API que casa com duas variações fica com a mais específica
//     ("Azul Claro" ganha de "Azul"); empate é disputa;
//  4. cada variação precisa de exatamente 1 candidato e cada candidato serve
//     uma variação só;
//  5. variação sem par na API (ex.: SanDisk 16GB que a C7 não vende): se a
//     MAIORIA casou (e com 2+ produtos da API), liga as que casaram e a sem par
//     fica sem ligação, com estoque 0. Variação com 2+ candidatos é sempre
//     disputa (vai para a tela).
import { type C7Produto, ehVariacaoDeFaixa, gtinValido, ligarVariacoes, normTexto, type VarianteVelo } from "./c7Link.ts";
import { fotosQueBatem, type HashesDeImagem, indexarFotos, similaridadeNome } from "./c7Foto.ts";

/** Nome-base parecido o bastante para entrar na família (Dice, sem palavras vazias). */
export const NOME_BASE_MINIMO = 0.5;

const UNIDADES = "gb|tb|mb|cm|mm|m|ml|l|kg|g|w|v|un|led|leds|pcs|pecas|metros|mah|pol";
const SINONIMOS: Record<string, string> = {
  unidade: "un", unidades: "un", und: "un", unid: "un", unds: "un", pecas: "pcs", peca: "pcs", pc: "pcs",
  metro: "m", metros: "m", mts: "m", mt: "m", polegadas: "pol", polegada: "pol", litros: "l", litro: "l",
};
const VAZIAS = new Set(["com", "de", "da", "do", "e", "cor", "tamanho", "tipo", "modelo", "a", "o", "para", "p"]);

/** Tokens normalizados, com número + unidade juntos ("1 TB" → "1tb", "12 unidades" → "12un"). */
function tokensBase(texto: unknown): string[] {
  const palavras = normTexto(texto).split(" ").filter(Boolean).map((p) => SINONIMOS[p] ?? p);
  const out: string[] = [];
  for (let i = 0; i < palavras.length; i++) {
    const p = palavras[i];
    const prox = palavras[i + 1];
    if (/^\d+$/.test(p) && prox && new RegExp(`^(${UNIDADES})$`).test(prox)) {
      out.push(p + prox);
      i++;
    } else {
      out.push(p);
    }
  }
  // "8G" = "8GB" (memória/armazenamento). Vale dos dois lados, então "500g" vira
  // "500gb" no valor e no nome igualmente e continua casando.
  return out.map((t) => t.replace(/^(\d+)g$/, "$1gb"));
}

/** Tokens do valor da variação (o que precisa aparecer no nome do produto da API). */
export function tokensDoValor(valor: unknown): string[] {
  return [...new Set(tokensBase(valor).filter((t) => !VAZIAS.has(t)))];
}

/** Tokens do nome do produto da API: forma junta ("128gb") e, por garantia, "12un" também como "12" e "un". */
export function tokensDoNome(nome: unknown): Set<string> {
  const s = new Set<string>();
  for (const t of tokensBase(nome)) {
    s.add(t);
    // "12un" também como "12" + "un"; a parte numérica sozinha não vale para "8gb" ≠ "128gb".
    const m = t.match(new RegExp(`^(\\d+)(${UNIDADES})$`));
    if (m) { s.add(m[1]); s.add(m[2]); }
  }
  return s;
}

export type VariacaoReal = { indice: number; name: string; value: string; sku: string | null; tokens: string[] };

/** Variações reais (sem faixa de preço e com valor). */
export function variacoesReais(variants: VarianteVelo[]): VariacaoReal[] {
  const out: VariacaoReal[] = [];
  variants.forEach((v, indice) => {
    const value = String(v.value ?? "").trim();
    if (!value || ehVariacaoDeFaixa(v.name, v.value)) return;
    out.push({ indice, name: String(v.name ?? ""), value, sku: typeof v.sku === "string" && v.sku ? v.sku : null, tokens: tokensDoValor(value) });
  });
  return out;
}

export type VeloParaVariacao = {
  external_id: string;
  title: string | null;
  gtin?: string | null;
  images: string[];
  variants: VarianteVelo[];
  /** ids da API que já são deste produto (ligação atual): podem ser reaproveitados */
  proprios?: string[];
};
export type ApiParaVariacao = { produto: C7Produto; imagens: string[] };

export type LigacaoDeVariacao = {
  indice: number;
  valor: string;
  c7_product_id: string;
  c7_variation_id: string | null;
  por: "opcao" | "nome";
};
export type ResultadoVariacao =
  | { status: "ligaria"; variacoes: LigacaoDeVariacao[]; produtos_api: number; familia: string[]; sem_par: Array<{ indice: number; valor: string }> }
  | { status: "um_produto_com_opcoes"; c7_product_id: string; variacoes: LigacaoDeVariacao[] }
  | {
    status: "nao";
    motivo:
      | "sem_variacoes_reais"
      | "sem_familia"
      | "variacao_sem_candidato"
      | "variacao_com_varios_candidatos"
      | "produto_api_em_duas_variacoes";
    familia: string[];
    /** por variação, os candidatos achados (para a tela de admin) */
    candidatos: Array<{ valor: string; ids: string[] }>;
  };

/** Nome sem os tokens das variações, para comparar a "família". */
function nomeBase(nome: unknown, tokensVariacoes: Set<string>): string {
  return tokensBase(nome).filter((t) => !tokensVariacoes.has(t)).join(" ");
}

/**
 * Família do produto Velo: produtos da API (já filtrados para os livres + os
 * próprios) com GTIN igual, foto igual ou nome-base parecido.
 */
export function familiaDe(
  velo: VeloParaVariacao,
  apis: ApiParaVariacao[],
  reais: VariacaoReal[],
  hashes?: HashesDeImagem,
): ApiParaVariacao[] {
  const gtin = gtinValido(velo.gtin);
  const todosTokens = new Set(reais.flatMap((r) => r.tokens));
  const base = nomeBase(velo.title, todosTokens);
  const idxFotos = indexarFotos(apis.map((a) => ({ id: a.produto.id, nome: a.produto.nome, imagens: a.imagens })), hashes);
  const porFoto = fotosQueBatem({ external_id: velo.external_id, title: velo.title, images: velo.images }, idxFotos, hashes);
  return apis.filter((a) => {
    if (gtin && gtinValido(a.produto.gtin) === gtin) return true;
    if (porFoto.has(a.produto.id)) return true;
    return similaridadeNome(base, nomeBase(a.produto.nome, todosTokens)) >= NOME_BASE_MINIMO;
  });
}

export function ligarPorVariacao(
  velo: VeloParaVariacao,
  apis: ApiParaVariacao[],
  hashes?: HashesDeImagem,
): ResultadoVariacao {
  const reais = variacoesReais(velo.variants);
  if (reais.length < 2) return { status: "nao", motivo: "sem_variacoes_reais", familia: [], candidatos: [] };
  const familia = familiaDe(velo, apis, reais, hashes);
  const idsFamilia = familia.map((a) => a.produto.id);
  if (familia.length === 0) return { status: "nao", motivo: "sem_familia", familia: [], candidatos: [] };

  // Candidatos por variação: [api id, id da opção | null, por]
  const cands = new Map<number, Array<{ id: string; opcao: string | null; por: "opcao" | "nome" }>>();
  for (const r of reais) cands.set(r.indice, []);

  for (const a of familia) {
    // a) produto da API com opções dentro: cada opção casa com no máximo uma variação.
    const lig = ligarVariacoes(reais.map((r) => velo.variants[r.indice]), a.produto);
    const viaOpcao = new Set<number>();
    lig.forEach((l, i) => {
      if (l.c7_variation_id) {
        cands.get(reais[i].indice)!.push({ id: a.produto.id, opcao: l.c7_variation_id, por: "opcao" });
        viaOpcao.add(reais[i].indice);
      }
    });
    if (viaOpcao.size > 0) continue;
    // b) pelo nome: variações cujo valor inteiro aparece no nome; fica a mais específica.
    const nome = tokensDoNome(a.produto.nome);
    const batem = reais.filter((r) => r.tokens.length > 0 && r.tokens.every((t) => nome.has(t)));
    const maximas = batem.filter((r) =>
      !batem.some((o) => o !== r && o.tokens.length > r.tokens.length && r.tokens.every((t) => o.tokens.includes(t)))
    );
    for (const r of maximas) cands.get(r.indice)!.push({ id: a.produto.id, opcao: null, por: "nome" });
  }

  const candidatos = reais.map((r) => ({ valor: r.value, ids: [...new Set(cands.get(r.indice)!.map((c) => c.id))] }));
  const naoLiga = (motivo: Extract<ResultadoVariacao, { status: "nao" }>["motivo"]): ResultadoVariacao =>
    ({ status: "nao", motivo, familia: idsFamilia, candidatos });

  if (reais.some((r) => cands.get(r.indice)!.length > 1)) return naoLiga("variacao_com_varios_candidatos");
  const comPar = reais.filter((r) => cands.get(r.indice)!.length === 1);
  const semPar = reais.filter((r) => cands.get(r.indice)!.length === 0);
  // Sem par só é aceito se a maioria casou; o resto da conferência (2+ produtos) vem abaixo.
  if (semPar.length > 0 && comPar.length * 2 <= reais.length) return naoLiga("variacao_sem_candidato");

  const escolhas: LigacaoDeVariacao[] = comPar.map((r) => {
    const c = cands.get(r.indice)![0];
    return { indice: r.indice, valor: r.value, c7_product_id: c.id, c7_variation_id: c.opcao, por: c.por };
  });
  // Cada produto da API (sem opção) serve uma variação só; com opção, cada opção uma só.
  const chave = (e: LigacaoDeVariacao) => `${e.c7_product_id}|${e.c7_variation_id ?? ""}`;
  const usoChave = new Map<string, number>();
  for (const e of escolhas) usoChave.set(chave(e), (usoChave.get(chave(e)) ?? 0) + 1);
  const semOpcao = new Set(escolhas.filter((e) => !e.c7_variation_id).map((e) => e.c7_product_id));
  if ([...usoChave.values()].some((n) => n > 1) || escolhas.some((e) => e.c7_variation_id && semOpcao.has(e.c7_product_id))) {
    return naoLiga("produto_api_em_duas_variacoes");
  }
  const produtos = new Set(escolhas.map((e) => e.c7_product_id));
  if (produtos.size === 1) {
    // Tudo num produto só: com sem par, não há ligação por variação a fazer.
    if (semPar.length > 0) return naoLiga("variacao_sem_candidato");
    return { status: "um_produto_com_opcoes", c7_product_id: escolhas[0].c7_product_id, variacoes: escolhas };
  }
  return {
    status: "ligaria", variacoes: escolhas, produtos_api: produtos.size, familia: idsFamilia,
    sem_par: semPar.map((r) => ({ indice: r.indice, valor: r.value })),
  };
}

/**
 * Produto "principal" (o que fica em catalog_products.c7_product_id): o da
 * primeira variação real na ordem do variants. Estável enquanto a ordem das
 * variações não mudar.
 */
export function principalDe(variacoes: LigacaoDeVariacao[]): string | null {
  const ord = [...variacoes].sort((a, b) => a.indice - b.indice);
  return ord[0]?.c7_product_id ?? null;
}

/**
 * Ids da API usados por um produto do catálogo: o principal e os das
 * variações. Serve para a regra "um produto da API é de um produto Velo só".
 */
export function idsApiDoProduto(c7ProductId: unknown, variantsRaw: unknown): string[] {
  const ids = new Set<string>();
  if (typeof c7ProductId === "string" && c7ProductId) ids.add(c7ProductId);
  let v: unknown = variantsRaw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { v = []; }
  }
  if (Array.isArray(v)) {
    for (const x of v as VarianteVelo[]) if (typeof x?.c7_product_id === "string" && x.c7_product_id) ids.add(x.c7_product_id);
  }
  return [...ids];
}

/**
 * Grava a escolha nas variações: cada variação real recebe o c7_product_id (e
 * o c7_variation_id quando houver) da escolha; variação real sem escolha fica
 * sem ligação (sem par → estoque 0 na sync). Variações de faixa não mudam.
 */
export function aplicarEscolhas(
  variants: VarianteVelo[],
  escolhas: Array<{ indice: number; c7_product_id: string; c7_variation_id: string | null }>,
): VarianteVelo[] {
  const porIndice = new Map(escolhas.map((e) => [e.indice, e]));
  return variants.map((v, i) => {
    if (ehVariacaoDeFaixa(v.name, v.value)) return v;
    const { c7_product_id: _p, c7_variation_id: _v, ...resto } = v;
    const e = porIndice.get(i);
    if (!e) return resto;
    return { ...resto, c7_product_id: e.c7_product_id, ...(e.c7_variation_id ? { c7_variation_id: e.c7_variation_id } : {}) };
  });
}

/** O produto está ligado por variação (alguma variação tem o seu c7_product_id)? */
export function ligadoPorVariacao(variantsRaw: unknown): boolean {
  let v: unknown = variantsRaw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return false; }
  }
  return Array.isArray(v) && (v as VarianteVelo[]).some((x) => typeof x?.c7_product_id === "string" && !!x.c7_product_id);
}
