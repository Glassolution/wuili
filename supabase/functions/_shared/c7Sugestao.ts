// Sugestão por variação em "Ligações para conferir" (29/12/2026, pedido do dono). Sem I/O.
//
// Para cada variação da Velo, procura no catálogo da API da C7 o item (ou a opção) dela,
// por SKU, GTIN, foto, nome e preço. NADA é aplicado aqui: é só o que a tela mostra, com o
// grau de certeza e o motivo. Quem aplica é o admin, produto por produto.
//   • manter     → já está no item certo;
//   • trocar     → a C7 tem um item separado para ela;
//   • sortida    → a C7 tem um item só para as cores: manda a que tiver;
//   • sem_par    → a C7 não vende essa variação: fica com estoque zero;
//   • escolher   → sem prova suficiente. O produto não pode ser aplicado: o admin escolhe à mão.
import { type C7Produto, gtinValido, ligarVariacoes, normTexto, opcoesReais, type VarianteVelo } from "./c7Link.ts";
import { fotosQueBatem, type IndiceFotos, imagensDaApi, indexarFotos } from "./c7Foto.ts";
import { idsApiDoProduto, tokensDoNome, tokensDoValor, type VariacaoReal, variacoesReais } from "./c7Variacao.ts";

export type TipoSugestao = "manter" | "trocar" | "sortida" | "sem_par" | "escolher";
export type Certeza = "alta" | "media" | "baixa";
export type Sugestao = {
  indice: number;
  valor: string;
  tipo: TipoSugestao;
  certeza: Certeza | null;
  c7_product_id: string | null;
  c7_variation_id: string | null;
  motivo: string;
};
export type VeloParaSugerir = {
  external_id: string;
  title: string | null;
  gtin: string | null;
  images: string[];
  cost_price: number | null;
  c7_product_id: string | null;
  variants: VarianteVelo[];
};
type ItemIndice = { p: C7Produto; nome: Set<string>; base: Set<string>; cores: Set<string>; modelos: Set<string>; sku: string; preco: number | null };
export type IndiceSugestao = { itens: ItemIndice[]; porId: Map<string, ItemIndice>; fotos: IndiceFotos };

const NOME_FAMILIA = 0.5;
const PRECO_MAX = 1.6; // acima disso a ligação cairia de novo na revisão de preço
const VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "com", "para", "p", "em", "a", "o", "as", "os", "um", "uma", "kit", "novo", "nova", "cor", "cores", "tamanho"]);
const CORES: Record<string, string> = {
  preto: "preto", preta: "preto", black: "preto", branco: "branco", branca: "branco", white: "branco",
  vermelho: "vermelho", vermelha: "vermelho", red: "vermelho", azul: "azul", blue: "azul", rosa: "rosa", pink: "rosa",
  verde: "verde", green: "verde", amarelo: "amarelo", amarela: "amarelo", roxo: "roxo", roxa: "roxo", lilas: "lilas",
  laranja: "laranja", cinza: "cinza", grafite: "grafite", dourado: "dourado", dourada: "dourado", gold: "dourado",
  prata: "prata", prateado: "prata", prateada: "prata", silver: "prata", marrom: "marrom", bege: "bege", nude: "nude",
  vinho: "vinho", colorido: "colorido", colorida: "colorido", transparente: "transparente", bronze: "bronze", turquesa: "turquesa",
};

const canonico = (t: string) => CORES[t] ?? t;
const coresDe = (ts: Iterable<string>) => new Set([...ts].map((t) => CORES[t]).filter((c): c is string => !!c));
/** "ws887", "2725", "p33m": código de modelo. Medida ("100un", "10m", "4k") não é. */
const modelosDe = (ts: Iterable<string>) =>
  new Set([...ts].filter((t) => /\d/.test(t) && t.length >= 3 && !/^\d+(gb|tb|mb|cm|mm|m|ml|l|kg|g|w|v|un|k|led|leds|pcs|metros|mah|pol|hz|ghz|x\d+)$/.test(t)));
const positivo = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
};
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const baseDe = (nome: Set<string>) => new Set([...nome].filter((t) => t.length >= 2 && !VAZIAS.has(t)));

/** Prepara a lista da API uma vez para todos os produtos da tela. */
export function indexarParaSugestao(produtos: C7Produto[]): IndiceSugestao {
  const itens = produtos.map((p): ItemIndice => {
    const nome = new Set([...tokensDoNome(p.nome)].map(canonico));
    const base = baseDe(nome);
    return { p, nome, base, cores: coresDe(nome), modelos: modelosDe(base), sku: normTexto(p.sku), preco: positivo(p.preco) };
  });
  return {
    itens,
    porId: new Map(itens.map((i) => [i.p.id, i])),
    fotos: indexarFotos(produtos.map((p) => ({ id: p.id, nome: p.nome, imagens: imagensDaApi(p).urls }))),
  };
}

/** "Cabo 2 3 metros" serve a "2 metros" e a "3 metros": o número solto conta com a unidade que vem depois. */
function noNome(nome: Set<string>, t: string): boolean {
  const m = t.match(/^(\d+)([a-z]+)$/);
  return nome.has(t) || (!!m && nome.has(m[1]) && nome.has(m[2]));
}

function parecenca(a: Set<string>, b: Set<string>, fora: Set<string>): number {
  let na = 0, nb = 0, comuns = 0;
  for (const t of a) if (!fora.has(t)) { na++; if (b.has(t)) comuns++; }
  for (const t of b) if (!fora.has(t)) nb++;
  return na && nb ? (2 * comuns) / (na + nb) : 0;
}

type Par = { v: number; item: ItemIndice; opcao: string | null; nota: number; forte: boolean; nomeParecido: number; precoOk: boolean; ocupado: boolean; provas: string[] };

/** `null` = produto sem duas variações de verdade: nada a sugerir por variação. */
export function sugerirVariacoes(
  velo: VeloParaSugerir,
  idx: IndiceSugestao,
  donoDe: (apiId: string) => string | undefined,
): Sugestao[] | null {
  const reais = variacoesReais(velo.variants);
  if (reais.length < 2) return null;
  const vs = velo.variants;
  const tokens = reais.map((r) => [...new Set(tokensDoValor(r.value).map(canonico))]);
  const coresDoValor = tokens.map((t) => coresDe(t));
  const ehCor = reais.every((r, i) => /^cor(es)?$/.test(normTexto(r.name)) && coresDoValor[i].size > 0);
  const daVariacao = new Set(tokens.flat());
  const base = baseDe(new Set([...tokensDoNome(velo.title)].map(canonico)));
  const modelos = new Set([...modelosDe(base)].filter((t) => !daVariacao.has(t)));
  const gtin = gtinValido(velo.gtin);
  const fotos = fotosQueBatem({ external_id: velo.external_id, title: velo.title, images: velo.images }, idx.fotos);
  const proprios = new Set(idsApiDoProduto(velo.c7_product_id, vs));
  const custo = (r: VariacaoReal) => positivo(vs[r.indice].cost_price) ?? positivo(velo.cost_price);

  // Ligação de hoje, pela mesma regra da compra: ligado por variação, a variação manda.
  const porVariacao = reais.some((r) => texto(vs[r.indice].c7_product_id));
  const hoje = reais.map((r) => {
    const pid = texto(vs[r.indice].c7_product_id) ?? (porVariacao ? null : texto(velo.c7_product_id));
    return pid ? { pid, opcao: texto(vs[r.indice].c7_variation_id) } : null;
  });
  const chave = (pid: string, opcao: string | null) => `${pid}|${opcao ?? ""}`;
  const usoHoje = new Map<string, number>();
  for (const h of hoje) if (h) usoHoje.set(chave(h.pid, h.opcao), (usoHoje.get(chave(h.pid, h.opcao)) ?? 0) + 1);

  // 1) Pares possíveis: cada variação com cada item (ou opção) da família.
  const pares: Par[] = [];
  const skusDaVelo = reais.map((r) => normTexto(vs[r.indice].sku));
  for (const item of idx.itens) {
    const proprio = proprios.has(item.p.id);
    const gtinIgual = !!gtin && gtinValido(item.p.gtin) === gtin;
    const fotoIgual = fotos.has(item.p.id);
    const nome = parecenca(base, item.base, daVariacao);
    // WS-887 e WS-889 têm o nome quase igual e são produtos diferentes.
    const deles = [...item.modelos].filter((t) => !daVariacao.has(t));
    const outroModelo = modelos.size > 0 && deles.length > 0 && !deles.some((t) => modelos.has(t));
    const skuExato = item.sku ? skusDaVelo.filter((s) => s === item.sku).length === 1 : false;
    if (!proprio && !gtinIgual && !skuExato && !(fotoIgual && nome >= 0.3) && !(nome >= NOME_FAMILIA && !outroModelo)) continue;
    const dono = donoDe(item.p.id);
    const ocupado = !!dono && dono !== velo.external_id;
    const juntar = (v: number, opcao: string | null, precoItem: number | null, provaExata: string | null) => {
      const c = custo(reais[v]);
      const razao = c && precoItem ? precoItem / c : null;
      if (razao !== null && razao > PRECO_MAX && !proprio) return;
      const precoOk = razao !== null && razao >= 0.6 && razao <= 1.3;
      const provas = [provaExata, gtinIgual ? "GTIN igual" : null, fotoIgual ? "foto igual" : null, precoOk ? "preço perto" : null]
        .filter((x): x is string => !!x);
      pares.push({
        v, item, opcao, ocupado, precoOk, provas, nomeParecido: nome,
        // Nome parecido, sozinho, nunca é certeza alta.
        forte: provaExata !== null || gtinIgual || fotoIgual || proprio,
        nota: (provaExata ? 1 : 0) + (gtinIgual ? 1 : 0) + (fotoIgual ? 0.7 : 0) + nome + (precoOk ? 0.3 : 0) + (proprio ? 0.2 : 0),
      });
    };
    const opcoes = opcoesReais(item.p);
    if (opcoes.length > 0) {
      const lig = ligarVariacoes(reais.map((r) => vs[r.indice]), item.p);
      lig.forEach((l, v) => {
        const o = l.c7_variation_id ? opcoes.find((x) => x.id === l.c7_variation_id) : undefined;
        if (o) juntar(v, o.id, positivo(o.preco) ?? item.preco, l.metodo === "sku" ? "SKU igual" : "opção com o mesmo nome");
      });
      continue;
    }
    // O valor inteiro da variação precisa estar no nome; ganha a mais específica ("azul claro" antes de "azul").
    const batem = reais.map((_, v) => v).filter((v) => tokens[v].length > 0 && tokens[v].every((t) => noNome(item.nome, t))
      // "Preto com verde" não é a variação "Preto".
      && (coresDoValor[v].size === 0 || [...item.cores].every((c) => coresDoValor[v].has(c))));
    const maximas = batem.filter((v) => !batem.some((o) => o !== v && tokens[o].length > tokens[v].length && tokens[v].every((t) => tokens[o].includes(t))));
    if (skuExato) juntar(skusDaVelo.indexOf(item.sku), null, item.preco, "SKU igual");
    // Nome que serve a duas variações ("cabo 2 3 metros") não prova nenhuma.
    else if (maximas.length === 1) juntar(maximas[0], null, item.preco, null);
  }

  const out = new Map<number, Omit<Sugestao, "indice" | "valor">>();
  const nenhum = { c7_product_id: null, c7_variation_id: null };
  const usados = new Set<string>();
  // 2) Quem já tem um item só seu fica como está.
  hoje.forEach((h, v) => {
    const it = h && idx.porId.get(h.pid);
    if (!h || !it || usoHoje.get(chave(h.pid, h.opcao)) !== 1) return;
    const opcoes = opcoesReais(it.p);
    // Opção que sumiu, ou item com opções sem dizer qual é a dela: procura de novo.
    if (h.opcao ? !opcoes.some((o) => o.id === h.opcao) : opcoes.length > 0 && !porVariacao) return;
    usados.add(chave(h.pid, h.opcao));
    out.set(v, { tipo: "manter", certeza: "alta", c7_product_id: h.pid, c7_variation_id: h.opcao, motivo: "Já tem um item só dela na C7." });
  });

  // 3) Do par mais forte para o mais fraco, sem repetir item.
  const livres = pares.filter((p) => !p.ocupado).sort((a, b) => b.nota - a.nota);
  for (const p of livres) {
    const k = chave(p.item.p.id, p.opcao);
    if (out.has(p.v) || usados.has(k)) continue;
    usados.add(k);
    const mesmo = hoje[p.v]?.pid === p.item.p.id;
    const rival = livres.some((o) => o !== p && o.v === p.v && !usados.has(chave(o.item.p.id, o.opcao)) && p.nota - o.nota < 0.3);
    const certeza: Certeza = rival ? "baixa" : p.forte && p.precoOk ? "alta" : p.precoOk && p.nomeParecido >= 0.6 ? "media" : "baixa";
    const partes = [...(p.opcao ? [] : ["o nome do item traz a variação"]), ...p.provas];
    out.set(p.v, {
      tipo: mesmo ? "manter" : "trocar", certeza, c7_product_id: p.item.p.id, c7_variation_id: p.opcao,
      motivo: `${mesmo ? "É o item certo" : "Achei o item dela"}: ${partes.join(", ")}.${rival ? " Há outro item parecido: confira a foto." : ""}`,
    });
  }

  // 4) O que sobrou, item por item da ligação de hoje.
  const sobras = reais.map((_, v) => v).filter((v) => !out.has(v));
  const por = (vsIdx: number[], s: Omit<Sugestao, "indice" | "valor">) => vsIdx.forEach((v) => out.set(v, s));
  const semPar = (certeza: Certeza, motivo: string) => ({ tipo: "sem_par" as const, certeza, ...nenhum, motivo });
  const escolher = (motivo: string) => ({ tipo: "escolher" as const, certeza: null, ...nenhum, motivo });

  por(sobras.filter((v) => !hoje[v]), semPar("media", "Já estava sem par e a C7 continua sem item para ela."));
  for (const dividido of new Set(sobras.flatMap((v) => hoje[v]?.pid ?? []))) {
    const item = idx.porId.get(dividido);
    const sobra = sobras.filter((v) => hoje[v]?.pid === dividido);
    const noItem = reais.map((_, v) => v).filter((v) => out.get(v)?.tipo === "manter" && out.get(v)!.c7_product_id === dividido && !out.get(v)!.c7_variation_id);
    const skus = new Set(skusDaVelo);
    const skuUnico = skus.size === 1 && !skus.has("");
    if (!item) {
      por(sobra, escolher("O item ligado hoje não veio na lista da C7."));
    } else if (opcoesReais(item.p).length > 0) {
      por(sobra, semPar("alta", "A C7 lista as opções deste item e esta não está entre elas."));
    } else if (ehCor) {
      const sortida = (certeza: Certeza, motivo: string) => ({ tipo: "sortida" as const, certeza, c7_product_id: item.p.id, c7_variation_id: null, motivo });
      const dizSortida = /\b(sortid[ao]s?|cores variadas|(varias|diversas) cores|cor(es)? aleatorias?)\b/.test(normTexto(item.p.nome));
      const cor = [...item.cores].join(" e ");
      if (dizSortida) {
        por([...sobra, ...noItem], sortida("alta", "O nome do item na C7 já fala em cores sortidas."));
      } else if (item.cores.size > 1 && sobra.every((v) => [...coresDoValor[v]].every((c) => item.cores.has(c)))) {
        por([...sobra, ...noItem], sortida("media", `O nome do item na C7 já lista várias cores (${[...item.cores].join(", ")}).`));
      } else if (item.cores.size > 0 && skuUnico) {
        por([...sobra, ...noItem], sortida("baixa", `A C7 usa um SKU só para todas as cores, mas o nome do item diz "${cor}". Confirme com a C7 antes de aplicar.`));
      } else if (noItem.length > 0) {
        por(sobra, semPar("media", `O item da C7 é "${cor}" e não achei outro para esta cor.`));
      } else if (item.cores.size > 0) {
        por(sobra, escolher(`O item da C7 é "${cor}", que não é nenhuma destas variações.`));
      } else if (sobra.length === 1) {
        por(sobra, { tipo: "manter", certeza: "media", c7_product_id: item.p.id, c7_variation_id: null, motivo: "As outras têm item próprio; esta é a que sobra no item atual." });
      } else {
        por(sobra, sortida(skuUnico ? "media" : "baixa", skuUnico
          ? "A C7 tem um item só, sem cor no nome, e um SKU só para todas."
          : "A C7 tem um item só, sem cor no nome. Confirme com a C7 se ela manda a cor que tiver."));
      }
    } else if (noItem.length > 0) {
      por(sobra, semPar("media", "O item da C7 é de outra variação e não achei um para esta."));
    } else {
      // Tamanho, quantidade ou tipo nunca é "sortido": só um deles é o item da C7. O preço pode dizer qual.
      const perto = sobra.map((v) => ({ v, d: custo(reais[v]) && item.preco ? Math.abs(item.preco / custo(reais[v])! - 1) : Infinity })).sort((a, b) => a.d - b.d);
      if (sobra.length === 1) {
        por(sobra, { tipo: "manter", certeza: "media", c7_product_id: item.p.id, c7_variation_id: null, motivo: "As outras têm item próprio; esta é a que sobra no item atual." });
      } else if (perto[0].d <= 0.12 && perto[1].d >= 0.25) {
        por([perto[0].v], { tipo: "manter", certeza: "baixa", c7_product_id: item.p.id, c7_variation_id: null, motivo: "Só o preço desta bate com o do item da C7." });
        por(perto.slice(1).map((x) => x.v), semPar("baixa", "O preço não bate com o do item da C7 e não achei outro."));
      } else {
        por(sobra, escolher("O item da C7 não diz qual é a variação dele. Confira a foto e escolha à mão."));
      }
    }
  }

  // 5) A C7 tem o item, mas ele já é de outro produto da Velo: avisa e não dá a sugestão como certa.
  return reais.map((r, v) => {
    const s = out.get(v)!;
    const ocupado = s.tipo === "manter" || s.tipo === "trocar" ? undefined
      : pares.filter((p) => p.ocupado && p.v === v && (p.forte || p.nomeParecido >= 0.6)).sort((a, b) => b.nota - a.nota)[0];
    return {
      indice: r.indice, valor: r.value, ...s,
      ...(ocupado ? { certeza: s.certeza ? "baixa" as const : null, motivo: `${s.motivo} A C7 tem "${ocupado.item.p.nome}", já ligado a outro produto da Velo.` } : {}),
    };
  });
}

/** Mudou alguma coisa na C7 ou na ligação entre a tela e o clique? Compara esta assinatura. */
export function assinaturaDasSugestoes(sugestoes: Sugestao[], variants: VarianteVelo[]): string {
  return JSON.stringify(sugestoes.map((s) => [
    s.indice, s.valor, s.tipo, s.c7_product_id, s.c7_variation_id,
    texto(variants[s.indice]?.c7_product_id), texto(variants[s.indice]?.c7_variation_id),
  ]));
}

export type PlanoDasSugestoes =
  | { ok: false; motivo: "escolher" | "sem_item" }
  /** `so_confirma` = nenhuma ligação muda: só registra que o admin conferiu. */
  | { ok: true; so_confirma: boolean; escolhas: Array<{ indice: number; c7_product_id: string; c7_variation_id: string | null }> };

export function planoDasSugestoes(sugestoes: Sugestao[], velo: Pick<VeloParaSugerir, "c7_product_id" | "variants">): PlanoDasSugestoes {
  if (sugestoes.some((s) => s.tipo === "escolher")) return { ok: false, motivo: "escolher" };
  const escolhas = sugestoes.filter((s) => s.c7_product_id)
    .map((s) => ({ indice: s.indice, c7_product_id: s.c7_product_id!, c7_variation_id: s.c7_variation_id }));
  if (escolhas.length === 0) return { ok: false, motivo: "sem_item" };
  const porVariacao = sugestoes.some((s) => texto(velo.variants[s.indice]?.c7_product_id));
  const so_confirma = sugestoes.every((s) => {
    const v = velo.variants[s.indice];
    const pid = texto(v?.c7_product_id) ?? (porVariacao ? null : texto(velo.c7_product_id));
    return pid === s.c7_product_id && (pid === null || texto(v?.c7_variation_id) === s.c7_variation_id);
  });
  return { ok: true, so_confirma, escolhas };
}
