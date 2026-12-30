// c7-ligacao-admin
// ----------------
// Tela de admin "Ligação C7" (rodada C, 18/12/2026): liga à mão os produtos da
// Velo que GTIN e SKU não ligaram (c7_link_status = 'revisao') a produtos da
// API da C7. Só admin logado.
//
// Body:
//  • { acao: "listar" } → produtos ativos em revisão, cada um com até 4
//    candidatos (foto igual pelo nome do arquivo, nome parecido, preço perto)
//    e, se tiver 2+ variações reais, o candidato de cada variação; os ligados
//    a um produto só cujas variações estão em produtos separados na API com
//    disputa (para escolher por variação); e os produtos da API que nenhuma
//    linha usa (para a busca da tela).
//  • { acao: "ligar", external_id, c7_product_id } → liga o produto inteiro a
//    um produto da API (método 'manual'), liga as variações por dentro e já
//    aplica o produto da API com as regras da sync.
//  • { acao: "ligar_variacoes", external_id, escolhas: [{ indice, c7_product_id,
//    c7_variation_id? }] } → liga POR VARIAÇÃO (método 'manual'): cada variação
//    real ao seu produto da API; variação real sem escolha fica sem par (estoque
//    0). Vale para produto em revisão ou já ligado.
//  • { acao: "desligar", external_id } → tira a ligação e volta para revisão.
//  • { acao: "buscar_ligados", texto } → ligados pelo nome, com a ligação de
//    cada variação (para conferir, desligar ou refazer por variação).
//  • { acao: "listar_suspeitas" } → "Ligações para conferir": ligados que não são
//    comprados pela API: preço em revisão com aumento acima de 60%, ou duas ou mais
//    variações no mesmo item da C7.
//  • { acao: "aprovar_preco", external_id, custo_api, variacoes_vistas } → "ligação
//    certa": aplica o preço da C7 com as regras da sync (e confirma as variações).
//    Recusa se o preço ou a ligação mudou desde a tela.
//  • { acao: "confirmar_variacoes", external_id, variacoes_vistas } → "ligação certa" do
//    produto que só tinha variações no mesmo item. Não mexe em preço nem estoque.
//  • { acao: "aplicar_sugestoes", external_id, vistas } → aplica as sugestões por variação que
//    estavam na tela (listar_suspeitas). Refaz a conta e recusa se algo mudou. Um produto por vez.
//  • { acao: "ligar", ..., trocar: true } → troca o produto da C7 de um já ligado.
//
// Desligar marca c7_desligado_em: a sync não liga de novo sozinha. Ligar à mão limpa.
//
// Na API da C7 só faz GET /produtos. Nunca compra nem gera PIX.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { C7SemChave, c7Fetch, listarProdutosC7 } from "../_shared/c7Api.ts";
import { type C7Produto, ehVariacaoDeFaixa, ligarVariacoes, opcoesReais, type VarianteVelo } from "../_shared/c7Link.ts";
import { compararLigacao, leituraDaComparacao } from "../_shared/c7Conferencia.ts";
import { aumentoDaRevisao, ligacaoSuspeita } from "../_shared/c7Suspeita.ts";
import { ligacaoEmConferencia, variacoesNoMesmoItem, variacoesParaConferir } from "../_shared/c7EmConferencia.ts";
import { assinaturaDasSugestoes, indexarParaSugestao, planoDasSugestoes, sugerirVariacoes, type VeloParaSugerir } from "../_shared/c7Sugestao.ts";
import { type ApiParaFoto, candidatosPara, imagensDaApi, indexarFotos } from "../_shared/c7Foto.ts";
import {
  afetouUmaLinha,
  calcularAtualizacao,
  calcularAtualizacaoPorVariacao,
  estoqueDaApi,
  FILTRO_NAO_LIGADO,
} from "../_shared/c7Sync.ts";
import {
  type ApiParaVariacao,
  aplicarEscolhas,
  idsApiDoProduto,
  ligadoPorVariacao,
  ligarPorVariacao,
  variacoesReais,
} from "../_shared/c7Variacao.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

type LinhaTela = {
  external_id: string;
  title: string | null;
  images: unknown;
  cost_price: number | null;
  stock_quantity: number | null;
  is_active: boolean | null;
  variants: unknown;
  c7_sku: string | null;
  gtin: string | null;
  c7_link_status: string | null;
  c7_link_method: string | null;
  c7_product_id: string | null;
};
const COLUNAS_TELA = "external_id,title,images,cost_price,stock_quantity,is_active,variants,c7_sku,gtin,c7_link_status,c7_link_method,c7_product_id";
const COLUNAS_ATUALIZAR = "external_id,title,cost_price,stock_quantity,is_active,variants,c7_link_status,c7_product_id,c7_preco_revisao,c7_ausente_desde,c7_variacoes_ok";

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
const listaDeUrls = (raw: unknown): string[] => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && /^https?:\/\//i.test(u)) : [];
};
const lerVariantes = (raw: unknown): VarianteVelo[] => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
};
const texto = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

async function adminLogado(req: Request, supa: Supa): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await supa.auth.getUser(token);
  const id = data?.user?.id;
  if (!id) return null;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: id });
  return isAdmin === true ? id : null;
}

async function lerTudo<T>(montar: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await montar(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

/** Dono de cada produto da API (o principal e os das variações) entre os produtos ligados ou em revisão. */
async function donos(supa: Supa): Promise<{ linhas: LinhaTela[]; dono: Map<string, string> }> {
  const linhas = await lerTudo<LinhaTela>((from, to) =>
    supa.from("catalog_products").select(COLUNAS_TELA).eq("source", "c7drop").not("c7_link_status", "is", null)
      .order("external_id").range(from, to)
  );
  const dono = new Map<string, string>();
  for (const l of linhas) for (const id of idsApiDoProduto(l.c7_product_id, l.variants)) dono.set(id, l.external_id);
  return { linhas, dono };
}

/** Forma compacta do produto da API para a tela. */
function resumoApi(p: C7Produto, livre: boolean) {
  const im = imagensDaApi(p).urls;
  return {
    id: p.id,
    nome: p.nome,
    sku: p.sku ?? null,
    gtin: p.gtin ?? null,
    preco: num(p.preco),
    imagem: im[0] ?? null,
    estoque: estoqueDaApi(p),
    status: p.status ?? null,
    livre,
    opcoes: opcoesReais(p).map((o) => ({ id: o.id, nome: o.nome })),
  };
}

/** Variações reais do produto, com a ligação atual e os candidatos da API para cada uma. */
function variacoesDaTela(l: LinhaTela, apis: ApiParaVariacao[]) {
  const vs = lerVariantes(l.variants);
  const reais = variacoesReais(vs);
  if (reais.length < 2) return null;
  const r = ligarPorVariacao(
    { external_id: l.external_id, title: l.title, gtin: l.gtin, images: listaDeUrls(l.images), variants: vs },
    apis,
  );
  const sugestao = new Map<number, { id: string; opcao: string | null }>();
  if (r.status === "ligaria" || r.status === "um_produto_com_opcoes") {
    for (const v of r.variacoes) sugestao.set(v.indice, { id: v.c7_product_id, opcao: v.c7_variation_id });
  }
  const candidatosNao = r.status === "nao" ? r.candidatos : [];
  return {
    status: r.status,
    motivo: r.status === "nao" ? r.motivo : null,
    familia: r.status === "nao" || r.status === "ligaria" ? r.familia : [],
    itens: reais.map((x, i) => ({
      indice: x.indice,
      nome: x.name,
      valor: x.value,
      estoque: num(vs[x.indice]?.stock),
      ligado_a: texto(vs[x.indice]?.c7_product_id),
      opcao_ligada: texto(vs[x.indice]?.c7_variation_id),
      sugerido: sugestao.get(x.indice)?.id ?? null,
      opcao_sugerida: sugestao.get(x.indice)?.opcao ?? null,
      candidatos: sugestao.has(x.indice) ? [sugestao.get(x.indice)!.id] : candidatosNao[i]?.ids ?? [],
    })),
  };
}

function cartao<T extends object>(l: LinhaTela, extras: T) {
  return {
    external_id: l.external_id,
    titulo: l.title,
    imagens: listaDeUrls(l.images).slice(0, 4),
    custo: num(l.cost_price),
    estoque: num(l.stock_quantity),
    sku: l.c7_sku,
    gtin: l.gtin,
    metodo: l.c7_link_method,
    ...extras,
  };
}

async function listar(supa: Supa) {
  const [{ linhas, dono }, lista] = await Promise.all([donos(supa), listarProdutosC7()]);
  const porId = new Map(lista.produtos.map((p) => [p.id, p]));
  const livres = lista.produtos.filter((p) => !dono.has(p.id));
  const apisFoto: ApiParaFoto[] = livres.map((p) => ({ id: p.id, nome: p.nome, imagens: imagensDaApi(p).urls, preco: num(p.preco) }));
  const idx = indexarFotos(apisFoto);
  const livresVar: ApiParaVariacao[] = livres.map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
  const proprios = (l: LinhaTela): ApiParaVariacao[] =>
    idsApiDoProduto(l.c7_product_id, l.variants).map((id) => porId.get(id)).filter((p): p is C7Produto => !!p)
      .map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));

  const revisao = linhas.filter((l) => l.c7_link_status === "revisao" && l.is_active === true)
    .sort((a, b) => String(a.title ?? "").localeCompare(String(b.title ?? "")));
  const produtos = revisao.map((l) => {
    const images = listaDeUrls(l.images);
    const candidatos = candidatosPara({ external_id: l.external_id, title: l.title, images, cost_price: l.cost_price }, apisFoto, idx, 4);
    return cartao(l, {
      candidatos: candidatos.map((c) => ({ id: c.id, foto_bate: c.foto_bate, nome: c.nome, preco_proximo: c.preco_proximo })),
      variacoes: variacoesDaTela(l, livresVar),
    });
  });
  // Os com foto igual primeiro: são os mais rápidos de conferir.
  produtos.sort((a, b) => Number(!!b.candidatos[0]?.foto_bate) - Number(!!a.candidatos[0]?.foto_bate));

  // Ligados a um produto só, sem variação ligada, cujas variações parecem estar em
  // produtos separados na API mas com disputa: o admin escolhe por variação.
  const extrasApi = new Set<string>();
  const porVariacao = linhas
    .filter((l) => l.c7_link_status === "ligado" && !ligadoPorVariacao(l.variants))
    .filter((l) => {
      const vs = lerVariantes(l.variants);
      const reais = variacoesReais(vs);
      return reais.length >= 2 && reais.every((r) => !vs[r.indice].c7_variation_id);
    })
    .map((l) => ({ l, v: variacoesDaTela(l, [...livresVar, ...proprios(l)]) }))
    .filter(({ v }) => v && v.status === "nao" && (v.motivo === "produto_api_em_duas_variacoes" || v.motivo === "variacao_com_varios_candidatos"))
    .map(({ l, v }) => {
      for (const id of idsApiDoProduto(l.c7_product_id, l.variants)) extrasApi.add(id);
      return cartao(l, { ligado_a: idsApiDoProduto(l.c7_product_id, l.variants), variacoes: v });
    });

  return {
    ok: true,
    api_completa: lista.completa,
    api_total: lista.total,
    resumo: {
      em_revisao: produtos.length,
      com_foto_igual: produtos.filter((p) => p.candidatos.some((c) => c.foto_bate)).length,
      api_sem_ligacao: livres.length,
      por_variacao_para_escolher: porVariacao.length,
    },
    produtos,
    por_variacao: porVariacao,
    api: [
      ...livres.map((p) => resumoApi(p, true)),
      ...[...extrasApi].map((id) => porId.get(id)).filter((p): p is C7Produto => !!p).map((p) => resumoApi(p, false)),
    ],
  };
}

async function buscarLigados(supa: Supa, termo: string) {
  const t = termo.trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (t.length < 2) return { ok: true, produtos: [], api: [] };
  const { data, error } = await supa.from("catalog_products").select(COLUNAS_TELA)
    .eq("source", "c7drop").eq("c7_link_status", "ligado").ilike("title", `%${t}%`).order("title").limit(20);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as LinhaTela[];
  if (linhas.length === 0) return { ok: true, produtos: [], api: [] };
  const [{ dono }, lista] = await Promise.all([donos(supa), listarProdutosC7()]);
  const porId = new Map(lista.produtos.map((p) => [p.id, p]));
  const livres = lista.produtos.filter((p) => !dono.has(p.id));
  const livresVar: ApiParaVariacao[] = livres.map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
  const ids = new Set<string>();
  const produtos = linhas.map((l) => {
    const meus = idsApiDoProduto(l.c7_product_id, l.variants);
    meus.forEach((id) => ids.add(id));
    const proprios = meus.map((id) => porId.get(id)).filter((p): p is C7Produto => !!p)
      .map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
    return cartao(l, { ligado_a: meus, variacoes: variacoesDaTela(l, [...livresVar, ...proprios]) });
  });
  return {
    ok: true,
    produtos,
    api: [
      ...[...ids].map((id) => porId.get(id)).filter((p): p is C7Produto => !!p).map((p) => resumoApi(p, false)),
      ...livres.map((p) => resumoApi(p, true)),
    ],
  };
}

type LinhaConferir = LinhaTela & {
  c7_preco_revisao: { custo_atual?: number; custo_api?: number; detectado_em?: string; variacao?: string } | null;
  c7_variacoes_ok: string | null;
};

const paraSugerir = (l: LinhaTela): VeloParaSugerir => ({
  external_id: l.external_id, title: l.title, gtin: l.gtin, images: listaDeUrls(l.images), cost_price: num(l.cost_price),
  c7_product_id: l.c7_product_id, variants: lerVariantes(l.variants),
});

/** "Ligações para conferir": com estoque primeiro; depois o maior aumento, e por fim só variações. */
async function listarSuspeitas(supa: Supa) {
  const ligados = await lerTudo<LinhaConferir>((from, to) =>
    supa.from("catalog_products").select(`${COLUNAS_TELA},c7_preco_revisao,c7_variacoes_ok`)
      .eq("source", "c7drop").eq("c7_link_status", "ligado").order("external_id").range(from, to));
  const aumento = (l: LinhaConferir) => (ligacaoSuspeita(l.c7_preco_revisao) ? aumentoDaRevisao(l.c7_preco_revisao) ?? 0 : 0);
  const comEstoque = (l: LinhaConferir) => (l.is_active && (num(l.stock_quantity) ?? 0) > 0 ? 1 : 0);
  const linhas = ligados
    .filter((l) => aumento(l) > 0 || (l.is_active === true && variacoesParaConferir(l) !== null))
    .sort((a, b) => comEstoque(b) - comEstoque(a) || aumento(b) - aumento(a) || String(a.title ?? "").localeCompare(String(b.title ?? "")));
  if (linhas.length === 0) return { ok: true, api_completa: true, produtos: [], api: [] };
  const [{ dono }, lista, pubs] = await Promise.all([
    donos(supa),
    listarProdutosC7(),
    lerTudo<{ catalog_product_id: string; variation_value: string | null }>((from, to) =>
      supa.from("user_publications").select("catalog_product_id,variation_value").in("catalog_product_id", linhas.map((l) => l.external_id))
        .in("status", ["active", "paused"]).order("id").range(from, to)),
  ]);
  const porId = new Map(lista.produtos.map((p) => [p.id, p]));
  const livres = lista.produtos.filter((p) => !dono.has(p.id));
  const livresVar: ApiParaVariacao[] = livres.map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
  const ids = new Set<string>();
  // Com a lista da C7 pela metade, "sem par" seria chute: não sugere nada.
  const indice = lista.completa ? indexarParaSugestao(lista.produtos) : null;
  const produtos = linhas.map((l) => {
    const meus = idsApiDoProduto(l.c7_product_id, l.variants);
    meus.forEach((id) => ids.add(id));
    const proprios = meus.map((id) => porId.get(id)).filter((p): p is C7Produto => !!p).map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
    const sugestoes = indice ? sugerirVariacoes(paraSugerir(l), indice, (id) => dono.get(id)) : null;
    const comparacao = compararLigacao({ cost_price: l.cost_price, c7_product_id: l.c7_product_id, variants: lerVariantes(l.variants) }, porId);
    const anuncios = pubs.filter((p) => p.catalog_product_id === l.external_id);
    return cartao(l, {
      ligado_a: meus,
      variacoes: variacoesDaTela(l, [...livresVar, ...proprios]),
      revisao: l.c7_preco_revisao && ligacaoSuspeita(l.c7_preco_revisao)
        ? {
          custo_atual: num(l.c7_preco_revisao.custo_atual), custo_api: num(l.c7_preco_revisao.custo_api),
          diferenca_pct: aumentoDaRevisao(l.c7_preco_revisao), variacao: l.c7_preco_revisao.variacao ?? null, detectado_em: l.c7_preco_revisao.detectado_em ?? null,
        }
        : null,
      variacoes_vistas: variacoesParaConferir(l),
      sugestoes: sugestoes && {
        itens: sugestoes,
        vistas: assinaturaDasSugestoes(sugestoes, lerVariantes(l.variants)),
        da_para_aplicar: planoDasSugestoes(sugestoes, { c7_product_id: l.c7_product_id, variants: lerVariantes(l.variants) }).ok,
      },
      comparacao,
      leitura: leituraDaComparacao(comparacao),
      anuncios: { total: anuncios.length, sem_variacao: anuncios.filter((a) => !a.variation_value).length },
    });
  });
  return {
    ok: true,
    api_completa: lista.completa,
    produtos,
    api: [
      ...[...ids].map((id) => porId.get(id)).filter((p): p is C7Produto => !!p).map((p) => resumoApi(p, false)),
      ...livres.map((p) => resumoApi(p, true)),
    ],
  };
}

const LIGACAO_MUDOU = "A ligação das variações mudou. Atualize a lista e confira de novo.";

/** "Ligação certa" sem preço em revisão: as variações são mesmo o mesmo item da C7. */
async function confirmarVariacoes(supa: Supa, adminId: string, externalId: string, vistas: unknown) {
  const { data: linha, error: lErr } = await supa.from("catalog_products").select(COLUNAS_ATUALIZAR)
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  const pendente = linha.c7_link_status === "ligado" ? variacoesParaConferir(linha) : null;
  if (pendente === null) return json({ error: "Este produto não está mais em conferência. Atualize a lista." }, 409);
  if (pendente !== vistas) return json({ error: LIGACAO_MUDOU }, 409);
  // Se a ligação mudar entre a leitura e a gravação, o retrato deixa de bater e o produto segue barrado.
  const { data: gravou, error } = await supa.from("catalog_products").update({ c7_variacoes_ok: pendente })
    .eq("source", "c7drop").eq("external_id", externalId).eq("c7_link_status", "ligado").select("external_id");
  if (error) return json({ error: error.message }, 500);
  if (!afetouUmaLinha(gravou)) return json({ error: "Nada foi gravado: o produto mudou de situação. Atualize a lista." }, 409);
  console.log(`[c7-ligacao-admin] ${externalId} variações no mesmo item confirmadas (admin ${adminId})`);
  return json({ ok: true, preco_em_revisao: ligacaoSuspeita(linha.c7_preco_revisao) });
}

/** "Ligação certa": o admin aceita o preço da C7. Custo e variações passam a valer pelas regras da sync. */
async function aprovarPreco(supa: Supa, adminId: string, externalId: string, custoVisto: unknown, vistas: unknown) {
  const { data: linha, error: lErr } = await supa.from("catalog_products").select(COLUNAS_ATUALIZAR)
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  if (linha.c7_link_status !== "ligado" || !linha.c7_preco_revisao) return json({ error: "Este produto não está mais em conferência. Atualize a lista." }, 409);
  const pendente = variacoesParaConferir(linha);
  if (pendente !== null && pendente !== vistas) return json({ error: LIGACAO_MUDOU }, 409);
  if (!(await usarPrecoVip(supa))) return json({ error: "O preço da API está desligado (usar_preco_vip). Ligue antes de aprovar." }, 409);

  const lista = await listarProdutosC7();
  if (!lista.completa) return json({ error: "A API da C7 não devolveu a lista inteira agora. Tente de novo em alguns minutos." }, 503);
  const porId = new Map(lista.produtos.map((p) => [p.id, p]));
  if (idsApiDoProduto(linha.c7_product_id, linha.variants).some((id) => !porId.has(id))) {
    return json({ error: "Um dos produtos ligados sumiu da C7. Troque a variação ou desligue." }, 409);
  }
  const agora = new Date().toISOString();
  const opts = { travaPrecos: false, agora, usarPrecoApi: true };
  const calcular = (l: typeof linha) => ligadoPorVariacao(l.variants)
    ? calcularAtualizacaoPorVariacao(l, porId, opts)
    : calcularAtualizacao(l, porId.get(l.c7_product_id)!, opts);
  // O preço aprovado é o que estava na tela: se a C7 mudou de novo, o admin confere outra vez.
  const agoraNaApi = calcular({ ...linha, c7_preco_revisao: null }).revisao?.custo_api ?? null;
  if (agoraNaApi === null || Math.abs(agoraNaApi - Number(custoVisto)) >= 0.01) {
    return json({ error: "O preço na C7 mudou. Atualize a lista e confira de novo." }, 409);
  }
  const a = calcular({ ...linha, c7_preco_revisao: { ...linha.c7_preco_revisao, aprovar: true } });
  const { data: gravou, error } = await supa.from("catalog_products").update({ ...a.patch, ...(pendente !== null ? { c7_variacoes_ok: pendente } : {}), c7_preco_revisao: null, c7_sincronizado_em: agora, updated_at: agora })
    .eq("source", "c7drop").eq("external_id", externalId).eq("c7_link_status", "ligado").eq("c7_product_id", linha.c7_product_id).select("external_id");
  if (error) return json({ error: error.message }, 500);
  if (!afetouUmaLinha(gravou)) return json({ error: "Nada foi gravado: o produto mudou de situação. Atualize a lista." }, 409);
  console.log(`[c7-ligacao-admin] ${externalId} preço aprovado: ${linha.cost_price} → ${a.patch.cost_price ?? linha.cost_price} (admin ${adminId})`);
  if (a.mudouParaMl) repassarAoMl(externalId);
  return json({ ok: true, custo: a.patch.cost_price ?? num(linha.cost_price) });
}

async function buscarProdutoApi(id: string): Promise<C7Produto | null> {
  const r = await c7Fetch<C7Produto>(`/produtos/${encodeURIComponent(id)}`);
  if (r.ok && r.dados && (r.dados as C7Produto).id === id) return r.dados as C7Produto;
  // Sem o endpoint de um produto só (ou outra forma de resposta): procura na listagem.
  const lista = await listarProdutosC7();
  return lista.produtos.find((p) => p.id === id) ?? null;
}

async function usarPrecoVip(supa: Supa): Promise<boolean> {
  // Interruptor do custo VIP (0096): desligado (ou sem a coluna), a API não mexe em preço.
  const { data, error } = await supa.from("c7_sync_state").select("usar_preco_vip").eq("id", 1).maybeSingle();
  return !error && (data as { usar_preco_vip?: boolean } | null)?.usar_preco_vip === true;
}

function repassarAoMl(externalId: string) {
  const tarefa = fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-sync-stock`, {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ externalIds: [externalId] }),
  }).then((r) => r.text()).catch((e) => console.error("[c7-ligacao-admin] ml-sync-stock:", e));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  runtime?.waitUntil?.(tarefa);
}

async function ligar(supa: Supa, adminId: string, externalId: string, apiId: string, trocar = false) {
  const { data: linha, error: lErr } = await supa.from("catalog_products").select(COLUNAS_ATUALIZAR)
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  const jaLigado = linha.c7_link_status === "ligado";
  if (jaLigado && !trocar) return json({ error: "Este produto já está ligado." }, 409);
  if (jaLigado && linha.c7_product_id === apiId) return json({ error: "Este produto já está ligado a esse produto da C7." }, 409);

  const { dono } = await donos(supa);
  const outroId = dono.get(apiId);
  if (outroId && outroId !== externalId) return json({ error: `Esse produto da C7 já está ligado a outro produto da Velo (${outroId}).` }, 409);

  const api = await buscarProdutoApi(apiId);
  if (!api) return json({ error: "Produto não encontrado na API da C7." }, 404);

  const agora = new Date().toISOString();
  // Na troca, os ids da ligação antiga saem das variações antes de ligar a nova.
  const vs = jaLigado ? semIdsDaApi(linha.variants) : lerVariantes(linha.variants);
  const lig = ligarVariacoes(vs, api);
  const variants = vs.map((v, i) => (lig[i]?.c7_variation_id ? { ...v, c7_variation_id: lig[i].c7_variation_id } : v));
  // Calcula antes de gravar: a ligação nova nunca fica no banco sem a sua própria revisão de preço.
  const a = calcularAtualizacao({ ...linha, variants, c7_preco_revisao: null }, api, { travaPrecos: false, agora, usarPrecoApi: await usarPrecoVip(supa) });
  let q = supa.from("catalog_products").update({
    variants,
    ...a.patch,
    c7_preco_revisao: a.revisao,
    c7_product_id: apiId, c7_product_ids: [apiId], c7_link_status: "ligado", c7_link_method: "manual", c7_linked_at: agora, c7_desligado_em: null,
    c7_sincronizado_em: agora, updated_at: agora,
  }).eq("source", "c7drop").eq("external_id", externalId);
  // Só grava se o produto ainda está como foi lido.
  q = jaLigado ? q.eq("c7_link_status", "ligado").eq("c7_product_id", linha.c7_product_id) : q.or(FILTRO_NAO_LIGADO);
  const { data: gravou, error: gErr } = await q.select("external_id");
  if (gErr) {
    const duplicado = /duplicate|unique/i.test(gErr.message);
    return json({ error: duplicado ? "Esse produto da C7 acabou de ser ligado a outro produto." : gErr.message }, duplicado ? 409 : 500);
  }
  if (!afetouUmaLinha(gravou)) return json({ error: "Nada foi gravado: o produto mudou de situação. Atualize a lista." }, 409);
  console.log(`[c7-ligacao-admin] ${externalId} → ${apiId} (manual, admin ${adminId})`);

  if (a.mudouParaMl) repassarAoMl(externalId);
  return json({
    ok: true,
    variacoes_ligadas: lig.filter((x) => x?.c7_variation_id).length,
    custo_em_revisao: a.revisao ? { custo_atual: a.revisao.custo_atual, custo_api: a.revisao.custo_api } : null,
    estoque: estoqueDaApi(api),
  });
}

type Escolha = { indice: number; c7_product_id: string; c7_variation_id: string | null };

async function ligarVariacoesManual(supa: Supa, adminId: string, externalId: string, escolhasRaw: unknown) {
  if (!Array.isArray(escolhasRaw) || escolhasRaw.length === 0) return json({ error: "Escolha o produto da C7 de pelo menos uma variação." }, 400);
  const escolhas: Escolha[] = [];
  for (const e of escolhasRaw as Array<Record<string, unknown>>) {
    const indice = Number(e?.indice);
    const pid = texto(e?.c7_product_id);
    if (!Number.isInteger(indice) || !pid) return json({ error: "Escolha inválida." }, 400);
    escolhas.push({ indice, c7_product_id: pid, c7_variation_id: texto(e?.c7_variation_id) });
  }

  const { data: linha, error: lErr } = await supa.from("catalog_products").select(COLUNAS_ATUALIZAR)
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  if (linha.c7_link_status !== "ligado" && linha.c7_link_status !== "revisao") return json({ error: "Produto fora da ligação C7." }, 409);

  const vs = lerVariantes(linha.variants);
  const reais = new Set(variacoesReais(vs).map((r) => r.indice));
  if (escolhas.some((e) => !reais.has(e.indice))) return json({ error: "Variação inválida. Atualize a lista." }, 409);
  if (new Set(escolhas.map((e) => e.indice)).size !== escolhas.length) return json({ error: "Variação repetida." }, 400);
  // Cada produto da API (sem opção) serve uma variação; com opção, cada opção uma só.
  const chaves = escolhas.map((e) => `${e.c7_product_id}|${e.c7_variation_id ?? ""}`);
  if (new Set(chaves).size !== chaves.length) return json({ error: "O mesmo produto da C7 foi escolhido para duas variações." }, 400);
  const semOpcao = new Set(escolhas.filter((e) => !e.c7_variation_id).map((e) => e.c7_product_id));
  if (escolhas.some((e) => e.c7_variation_id && semOpcao.has(e.c7_product_id))) {
    return json({ error: "Um produto da C7 foi usado inteiro numa variação e por opção em outra." }, 400);
  }

  const ids = [...new Set(escolhas.map((e) => e.c7_product_id))];
  const { dono } = await donos(supa);
  const ocupado = ids.find((id) => dono.has(id) && dono.get(id) !== externalId);
  if (ocupado) return json({ error: `Um dos produtos da C7 já está ligado a outro produto da Velo (${dono.get(ocupado)}).` }, 409);

  const lista = await listarProdutosC7();
  if (!lista.completa) return json({ error: "A API da C7 não devolveu a lista inteira agora. Tente de novo em alguns minutos." }, 503);
  const porId = new Map(lista.produtos.map((p) => [p.id, p]));
  for (const e of escolhas) {
    const p = porId.get(e.c7_product_id);
    if (!p) return json({ error: "Produto não encontrado na API da C7." }, 404);
    if (e.c7_variation_id && !opcoesReais(p).some((o) => o.id === e.c7_variation_id)) return json({ error: "Opção não encontrada no produto da C7." }, 404);
  }

  return await gravarPorVariacao(supa, adminId, linha, escolhas, porId);
}

// deno-lint-ignore no-explicit-any -- linha do catálogo sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
async function gravarPorVariacao(supa: Supa, adminId: string, linha: any, escolhas: Escolha[], porId: Map<string, C7Produto>, sortida = false) {
  const externalId: string = linha.external_id;
  const vs = lerVariantes(linha.variants);
  const reais = new Set(variacoesReais(vs).map((r) => r.indice));
  const ids = [...new Set(escolhas.map((e) => e.c7_product_id))];
  const variants = aplicarEscolhas(vs, escolhas);
  const principal = [...escolhas].sort((a, b) => a.indice - b.indice)[0].c7_product_id;
  const agora = new Date().toISOString();
  const a = calcularAtualizacaoPorVariacao({ ...linha, variants, c7_preco_revisao: null }, porId, { travaPrecos: false, agora, usarPrecoApi: await usarPrecoVip(supa) });
  let q = supa.from("catalog_products").update({
    variants,
    ...a.patch,
    c7_preco_revisao: a.revisao,
    // Cor sortida aprovada: guarda o retrato da ligação nova para ela sair da conferência.
    ...(sortida ? { c7_variacoes_ok: variacoesNoMesmoItem({ c7_product_id: principal, variants: a.patch.variants ?? variants }) } : {}),
    c7_product_id: principal, c7_product_ids: ids, c7_link_status: "ligado", c7_link_method: "manual", c7_linked_at: agora, c7_desligado_em: null,
    c7_sincronizado_em: agora, updated_at: agora,
  }).eq("source", "c7drop").eq("external_id", externalId);
  // Só grava se o produto ainda está como foi lido.
  q = linha.c7_link_status === "ligado" ? q.eq("c7_link_status", "ligado").eq("c7_product_id", linha.c7_product_id) : q.or(FILTRO_NAO_LIGADO);
  const { data: gravou, error: gErr } = await q.select("external_id");
  if (gErr) {
    const duplicado = /duplicate|unique/i.test(gErr.message);
    return json({ error: duplicado ? "Esse produto da C7 acabou de ser ligado a outro produto." : gErr.message }, duplicado ? 409 : 500);
  }
  if (!afetouUmaLinha(gravou)) return json({ error: "Nada foi gravado: o produto mudou de situação. Atualize a lista." }, 409);
  console.log(`[c7-ligacao-admin] ${externalId} → por variação ${ids.join(",")} (manual, admin ${adminId})`);
  repassarAoMl(externalId);
  const semPar = [...reais].filter((i) => !escolhas.some((e) => e.indice === i)).map((i) => String(vs[i]?.value ?? ""));
  return json({ ok: true, variacoes_ligadas: escolhas.length, produtos_c7: ids.length, sem_par: semPar, estoque: a.patch.stock_quantity ?? linha.stock_quantity, preco_em_revisao: ligacaoSuspeita(a.revisao) });
}

/** "Aplicar sugestões" de UM produto: só o que estava na tela, conferido de novo aqui. */
async function aplicarSugestoes(supa: Supa, adminId: string, externalId: string, vistas: unknown) {
  const { data: linha, error: lErr } = await supa.from("catalog_products").select(`${COLUNAS_ATUALIZAR},images,gtin`)
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  if (!ligacaoEmConferencia(linha)) return json({ error: "Este produto não está mais em conferência. Atualize a lista." }, 409);

  const [{ dono }, lista] = await Promise.all([donos(supa), listarProdutosC7()]);
  if (!lista.completa) return json({ error: "A API da C7 não devolveu a lista inteira agora. Tente de novo em alguns minutos." }, 503);
  const velo = paraSugerir(linha);
  const sugestoes = sugerirVariacoes(velo, indexarParaSugestao(lista.produtos), (id) => dono.get(id));
  if (!sugestoes || assinaturaDasSugestoes(sugestoes, velo.variants) !== vistas) {
    return json({ error: "As sugestões mudaram. Atualize a lista e confira de novo." }, 409);
  }
  const plano = planoDasSugestoes(sugestoes, velo);
  if (!plano.ok) {
    return json({ error: plano.motivo === "escolher" ? "Há variação sem sugestão segura. Escolha à mão em Trocar variação." : "Nenhuma variação tem item na C7. Se for isso mesmo, desligue o produto." }, 409);
  }
  if (plano.so_confirma) {
    const retrato = variacoesParaConferir(linha);
    // Só o preço está em conferência: aqui não há o que gravar.
    if (retrato === null) return json({ error: "As variações já estão certas. Falta conferir o preço em Ligação certa." }, 409);
    return await confirmarVariacoes(supa, adminId, externalId, retrato);
  }
  const porId = new Map(lista.produtos.map((p) => [p.id, p]));
  return await gravarPorVariacao(supa, adminId, linha, plano.escolhas, porId, sugestoes.some((s) => s.tipo === "sortida"));
}

/** Variações sem os ids da API (as faixas de preço ficam como estão). */
function semIdsDaApi(raw: unknown): VarianteVelo[] {
  return lerVariantes(raw).map((v) => {
    if (ehVariacaoDeFaixa(v.name, v.value)) return v;
    const { c7_product_id: _p, c7_variation_id: _v, ...resto } = v;
    return resto;
  });
}

async function desligar(supa: Supa, adminId: string, externalId: string) {
  const { data: linha, error: lErr } = await supa.from("catalog_products").select("external_id,variants,c7_link_status,c7_product_id")
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  if (linha.c7_link_status !== "ligado") return json({ error: "Este produto não está ligado." }, 409);
  // Tira os ids da API das variações; estoque e preço ficam como estão até o scraper atualizar.
  const variants = semIdsDaApi(linha.variants);
  const agora = new Date().toISOString();
  const { data: gravou, error } = await supa.from("catalog_products").update({
    variants,
    c7_link_status: "revisao", c7_product_id: null, c7_product_ids: null, c7_link_method: null, c7_linked_at: null,
    c7_sincronizado_em: null, c7_preco_revisao: null, c7_ausente_desde: null,
    c7_desligado_em: agora, updated_at: agora,
  }).eq("source", "c7drop").eq("external_id", externalId).eq("c7_link_status", "ligado").select("external_id");
  if (error) return json({ error: error.message }, 500);
  if (!afetouUmaLinha(gravou)) return json({ error: "Nada foi gravado: o produto mudou de situação. Atualize a lista." }, 409);
  console.log(`[c7-ligacao-admin] ${externalId} desligado (era ${linha.c7_product_id}, admin ${adminId})`);
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const adminId = await adminLogado(req, supa);
  if (!adminId) return json({ error: "Acesso restrito" }, 403);
  const body = (await req.json().catch(() => ({}))) as {
    acao?: string;
    external_id?: string;
    c7_product_id?: string;
    escolhas?: unknown;
    texto?: string;
    trocar?: boolean;
    custo_api?: number;
    variacoes_vistas?: string | null;
    vistas?: string;
  };
  try {
    if (body.acao === "listar") return json(await listar(supa));
    if (body.acao === "buscar_ligados") return json(await buscarLigados(supa, String(body.texto ?? "")));
    if (body.acao === "listar_suspeitas") return json(await listarSuspeitas(supa));
    if (!body.external_id) return json({ error: "Informe o produto da Velo." }, 400);
    if (body.acao === "aprovar_preco") return await aprovarPreco(supa, adminId, body.external_id, body.custo_api, body.variacoes_vistas);
    if (body.acao === "confirmar_variacoes") return await confirmarVariacoes(supa, adminId, body.external_id, body.variacoes_vistas);
    if (body.acao === "ligar") {
      if (!body.c7_product_id) return json({ error: "Informe o produto da C7." }, 400);
      return await ligar(supa, adminId, body.external_id, body.c7_product_id, body.trocar === true);
    }
    if (body.acao === "ligar_variacoes") return await ligarVariacoesManual(supa, adminId, body.external_id, body.escolhas);
    if (body.acao === "aplicar_sugestoes") return await aplicarSugestoes(supa, adminId, body.external_id, body.vistas);
    if (body.acao === "desligar") return await desligar(supa, adminId, body.external_id);
    return json({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-ligacao-admin] erro:", msg);
    return json({ error: msg }, 500);
  }
});
