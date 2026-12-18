// c7-api-diagnostico
// ------------------
// Diagnóstico SOMENTE LEITURA da API da C7 Integra contra o catálogo Velo
// (etapa 1, rodada A). Não grava nada no catálogo nem em anúncios; a única
// escrita é guardar o próprio relatório em c7_sync_state.ultimo_diagnostico.
//
// Na API da C7 só chama: GET /carteira, GET /produtos e POST /pedidos/cotacao
// (a cotação não cobra). NUNCA chama POST /pedidos nem /carteira/recargas:
// o cliente _shared/c7Api.ts nem expõe essas chamadas.
//
// Quem pode chamar:
//   • admin logado (JWT) ou service role;
//   • ou o cabeçalho `x-c7-diagnostico-token` com o token de uso único de
//     c7_sync_state (gerado por SELECT public.c7_novo_token_diagnostico(),
//     vale 1 h). A função apaga o token ao aceitar, então ele serve uma vez só.
//     É assim que a Lovable dispara por SQL (net.http_post) sem ver chave nenhuma.
// Como quem dispara por SQL não lê a resposta, o resultado (inclusive erro)
// fica sempre em c7_sync_state.ultimo_diagnostico.
// Body opcional: { order_id?: uuid de dropship_orders para as cotações,
//                  pular_cotacao?: boolean,
//                  modo?: "fotos" → só a ligação por GTIN/SKU, a ligação por
//                         foto + nome dos que sobraram (rodada C) e o perfil
//                         dos campos para criar produto pela API, mais rápido;
//                  modo?: "variacoes" → só a simulação da ligação por variação
//                         (um produto Velo ligado a vários produtos da API) }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { C7SemChave, c7Fetch, cotarPedidoC7, listarProdutosC7, type C7NovoPedido } from "../_shared/c7Api.ts";
import {
  type C7Produto,
  ehVariacaoDeFaixa,
  gtinValido,
  indexarC7,
  ligarProduto,
  ligarVariacoes,
  normTexto,
  opcoesReais,
  type ProdutoVeloParaLigar,
  repetidosNaVelo,
  skusDoProdutoVelo,
  sugerirPorNome,
  type VarianteVelo,
} from "../_shared/c7Link.ts";
import { perfilParaCriar } from "../_shared/c7Perfil.ts";
import {
  type ApiParaVariacao,
  idsApiDoProduto,
  ligarPorVariacao,
  type ResultadoVariacao,
  variacoesReais,
  type VeloParaVariacao,
} from "../_shared/c7Variacao.ts";
import { type ApiParaFoto, type HashesDeImagem, hashDaImagem, hashesDasFotos, imagensDaApi, imagensVelo, ligarPorFoto, type VeloParaFoto } from "../_shared/c7Foto.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const C7DROP_BASE = "https://www.c7drop.com.br";
const C7DROP_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; VeloBot/1.0; +https://wuili.lovable.app)",
  Accept: "application/json",
};
const ORCAMENTO_MS = 130_000;

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

type DropLista = { id: string; slug: string; name: string; price: number | string | null; stock: number | null };
type DropVariante = { id?: string; name?: string; value?: string; tier?: string; price?: number | string | null; sku?: string | null };
type DropDetalhe = { id: string; slug: string; sku?: string | null; gtin?: string | null; variants?: DropVariante[] };

type VeloProduto = {
  external_id: string;
  title: string | null;
  cost_price: number | null;
  stock_quantity: number | null;
  is_active: boolean | null;
  is_blocked: boolean | null;
  variants: unknown;
  c7drop_id?: string | null;
  gtin?: string | null;
  c7_sku?: string | null;
  images?: unknown;
  c7_link_status?: string | null;
  c7_product_id?: string | null;
  c7_link_method?: string | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const sufixo = (s: string | null | undefined, n = 6) => (s ? `…${String(s).slice(-n)}` : null);
/**
 * Rodada C: liga por foto + nome os produtos em revisão contra os produtos da
 * API que ninguém ligou. Primeiro pelo nome do arquivo; para o que sobrar,
 * pelo hash do conteúdo das 2 primeiras fotos de cada lado, até o prazo.
 * Só simula: nada é gravado.
 */
async function etapaFotos(revisao: VeloProduto[], apiLivres: C7Produto[], prazo: number) {
  const velos: VeloParaFoto[] = revisao.map((p) => ({ external_id: p.external_id, title: p.title, images: imagensVelo(p.images), cost_price: p.cost_price }));
  const campos = new Map<string, number>();
  const apis: ApiParaFoto[] = apiLivres.map((p) => {
    const im = imagensDaApi(p);
    for (const c of im.campos) campos.set(c, (campos.get(c) ?? 0) + 1);
    return { id: p.id, nome: p.nome, imagens: im.urls, preco: num(p.preco) };
  });
  const porArquivo = ligarPorFoto(velos, apis);

  // Hash só do que o nome do arquivo não resolveu.
  const ligadosVelo = new Set(porArquivo.ligados.map((l) => l.external_id));
  const ligadosApi = new Set(porArquivo.ligados.map((l) => l.c7_product_id));
  const urls = new Set<string>();
  for (const v of velos) if (!ligadosVelo.has(v.external_id)) v.images.slice(0, 2).forEach((u) => urls.add(u));
  for (const a of apis) if (!ligadosApi.has(a.id)) a.imagens.slice(0, 2).forEach((u) => urls.add(u));
  const fila = [...urls];
  const hashes: HashesDeImagem = new Map();
  let falhas = 0, i = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (i < fila.length && Date.now() < prazo) {
      const u = fila[i++];
      const h = await hashDaImagem(u);
      if (h) hashes.set(u, h); else falhas++;
    }
  }));
  const final = hashes.size > 0 ? ligarPorFoto(velos, apis, hashes) : porArquivo;
  const nomeApi = new Map(apis.map((a) => [a.id, a.nome]));
  const tituloVelo = new Map(velos.map((v) => [v.external_id, v.title]));
  const porCaminho: Record<string, number> = {};
  for (const l of final.ligados) porCaminho[l.por] = (porCaminho[l.por] ?? 0) + 1;
  return {
    revisao_avaliados: velos.length,
    velo_com_foto: velos.filter((v) => v.images.length > 0).length,
    api_sem_ligacao: apis.length,
    api_com_foto: apis.filter((a) => a.imagens.length > 0).length,
    campos_de_imagem_na_api: Object.fromEntries([...campos].sort((a, b) => b[1] - a[1]).slice(0, 10)),
    ligariam: final.ligados.length,
    ligariam_so_pelo_nome_do_arquivo: porArquivo.ligados.length,
    por_caminho: porCaminho,
    nao_ligariam: final.motivos,
    hash: { imagens_na_fila: fila.length, calculados: hashes.size, falhas, completo: i >= fila.length },
    exemplos_ligariam: final.ligados.slice(0, 15).map((l) => ({
      produto: l.external_id, titulo: tituloVelo.get(l.external_id), api_id: l.c7_product_id, api_nome: nomeApi.get(l.c7_product_id), por: l.por, nome: l.nome,
    })),
    exemplos_nao_ligariam: final.naoLigados.filter((n) => n.candidatos.length > 0).slice(0, 10).map((n) => ({
      produto: n.external_id, titulo: tituloVelo.get(n.external_id), motivo: n.motivo, candidatos: n.candidatos.slice(0, 3).map((id) => nomeApi.get(id)),
    })),
  };
}

const variantesDe = (raw: unknown): VarianteVelo[] => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
};

async function dropJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${C7DROP_BASE}${path}`, { headers: C7DROP_HEADERS });
    if (!res.ok) {
      await res.text().catch(() => "");
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function listaC7Drop(): Promise<{ porSlug: Map<string, DropLista>; completa: boolean }> {
  const porSlug = new Map<string, DropLista>();
  let totalPaginas = 1;
  let completa = true;
  for (let page = 1; page <= Math.min(totalPaginas, 60); page++) {
    const r = await dropJson<{ products: DropLista[]; totalPages: number }>(`/api/products?page=${page}&limit=50`);
    if (!r || !Array.isArray(r.products)) {
      completa = false;
      break;
    }
    totalPaginas = Number(r.totalPages ?? 1);
    for (const p of r.products) if (p?.slug) porSlug.set(p.slug, p);
    if (r.products.length === 0) break;
  }
  return { porSlug, completa };
}

async function lerTudo<T>(supa: Supa, montar: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await montar(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

function faixaRazao(r: number): string {
  if (r < 0.7) return "api_30pct_ou_mais_abaixo";
  if (r < 0.95) return "api_5_a_30pct_abaixo";
  if (r <= 1.05) return "igual_mais_ou_menos_5pct";
  if (r <= 1.3) return "api_5_a_30pct_acima";
  return "api_30pct_ou_mais_acima";
}

function mediana(v: number[]): number | null {
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Consome o token de uso único: confere e apaga numa operação só. */
async function consumirTokenDiagnostico(supa: Supa, token: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  const { data, error } = await supa.from("c7_sync_state")
    .update({ diagnostico_token: null, diagnostico_token_expira_em: null, updated_at: new Date().toISOString() })
    .eq("id", 1)
    .eq("diagnostico_token", token)
    .gt("diagnostico_token_expira_em", new Date().toISOString())
    .select("id");
  return !error && Array.isArray(data) && data.length === 1;
}

/**
 * Ligação por variação (só simula, nada é gravado). Avalia os produtos em
 * revisão (ativos) e os ligados que têm 2+ variações reais sem nenhuma ligação
 * de variação (ex.: ligados à mão a um produto só). Candidatos: produtos da API
 * que ninguém usa + os que já são do próprio produto.
 */
async function etapaVariacoes(velo: VeloProduto[], apiProdutos: C7Produto[], prazo: number) {
  const dono = new Map<string, string>();
  for (const p of velo) for (const id of idsApiDoProduto(p.c7_product_id, p.variants)) dono.set(id, p.external_id);
  const semLigacaoDeVariacao = (p: VeloProduto) => {
    const vs = variantesDe(p.variants);
    const reais = variacoesReais(vs);
    return reais.length >= 2 && reais.every((r) => !vs[r.indice].c7_variation_id && !vs[r.indice].c7_product_id);
  };
  const revisao = velo.filter((p) => p.is_active !== false && p.c7_link_status === "revisao");
  const ligadosSemVar = velo.filter((p) => p.c7_link_status === "ligado" && semLigacaoDeVariacao(p));
  const alvos = [...revisao, ...ligadosSemVar];

  const apis = new Map<string, ApiParaVariacao>(apiProdutos.map((p) => [p.id, { produto: p, imagens: imagensDaApi(p).urls }]));
  const livres = [...apis.values()].filter((a) => !dono.has(a.produto.id));
  const paraVelo = (p: VeloProduto): VeloParaVariacao => ({
    external_id: p.external_id, title: p.title, gtin: p.gtin, images: imagensVelo(p.images), variants: variantesDe(p.variants),
  });
  const candidatosDe = (p: VeloProduto) => [
    ...livres,
    ...[...dono].filter(([, ext]) => ext === p.external_id).map(([id]) => apis.get(id)).filter((a): a is ApiParaVariacao => !!a),
  ];

  // Hash das 2 primeiras fotos de cada lado (a foto é um dos jeitos de achar a família).
  const urls = new Set<string>();
  for (const p of alvos) imagensVelo(p.images).slice(0, 2).forEach((u) => urls.add(u));
  for (const a of livres) a.imagens.slice(0, 2).forEach((u) => urls.add(u));
  for (const p of ligadosSemVar) for (const id of idsApiDoProduto(p.c7_product_id, p.variants)) apis.get(id)?.imagens.slice(0, 2).forEach((u) => urls.add(u));
  const h = await hashesDasFotos([...urls], prazo);

  const resultados = alvos.map((p) => ({ p, r: ligarPorVariacao(paraVelo(p), candidatosDe(p), h.hashes) }));
  // Um produto da API reivindicado por dois produtos Velo: nenhum dos dois liga.
  const uso = new Map<string, number>();
  for (const { r } of resultados) {
    if (r.status === "ligaria") for (const id of new Set(r.variacoes.map((v) => v.c7_product_id))) uso.set(id, (uso.get(id) ?? 0) + 1);
  }
  const finais = resultados.map(({ p, r }) => {
    if (r.status === "ligaria" && r.variacoes.some((v) => (uso.get(v.c7_product_id) ?? 0) > 1)) {
      return { p, r: { status: "nao", motivo: "produto_api_disputado", familia: r.familia, candidatos: [] } as unknown as ResultadoVariacao };
    }
    return { p, r };
  });

  const nomeApi = (id: string) => apis.get(id)?.produto.nome ?? id;
  const precoApi = (id: string) => num(apis.get(id)?.produto.preco);
  const resumir = (lista: typeof finais) => {
    const porResultado: Record<string, number> = {};
    for (const { r } of lista) {
      const k = r.status === "nao" ? `nao:${(r as { motivo: string }).motivo}` : r.status;
      porResultado[k] = (porResultado[k] ?? 0) + 1;
    }
    return porResultado;
  };
  const detalhe = ({ p, r }: (typeof finais)[number]) => {
    const vs = variantesDe(p.variants);
    const base = { produto: p.external_id, titulo: p.title, metodo: p.c7_link_method ?? null, status: r.status };
    if (r.status === "ligaria" || r.status === "um_produto_com_opcoes") {
      return {
        ...base,
        variacoes: r.variacoes.map((v) => ({
          valor: v.valor, api_id: v.c7_product_id, api_nome: nomeApi(v.c7_product_id), opcao: v.c7_variation_id, por: v.por,
          custo_velo: num(vs[v.indice]?.cost_price), preco_api: precoApi(v.c7_product_id),
        })),
      };
    }
    const n = r as Extract<ResultadoVariacao, { status: "nao" }>;
    return {
      ...base, motivo: n.motivo,
      variacoes: variacoesReais(vs).map((x) => x.value),
      candidatos: (n.candidatos ?? []).map((c) => ({ valor: c.valor, api: c.ids.slice(0, 3).map(nomeApi) })),
      familia: (n.familia ?? []).slice(0, 5).map(nomeApi),
    };
  };
  const revisaoFinais = finais.slice(0, revisao.length);
  const ligadosFinais = finais.slice(revisao.length);
  const porMetodo: Record<string, number> = {};
  for (const p of ligadosSemVar) porMetodo[p.c7_link_method ?? "?"] = (porMetodo[p.c7_link_method ?? "?"] ?? 0) + 1;
  return {
    hash: { imagens: urls.size, calculados: h.hashes.size, falhas: h.falhas, completo: h.completo },
    api_livres: livres.length,
    revisao: {
      ativos: revisao.length,
      com_variacoes_reais: revisao.filter((p) => variacoesReais(variantesDe(p.variants)).length >= 2).length,
      resultado: resumir(revisaoFinais),
      ligariam: revisaoFinais.filter((x) => x.r.status === "ligaria").map(detalhe),
      exemplos_nao: revisaoFinais.filter((x) => x.r.status !== "ligaria" && variacoesReais(variantesDe(x.p.variants)).length >= 2).slice(0, 20).map(detalhe),
    },
    // Ligado a um produto só cuja API também tem um produto só (ex.: "Cor Sortida")
    // está certo (decisão do dono, 18/12): conta, mas não entra na lista.
    ligados_com_variacoes_sem_ligacao: {
      total: ligadosSemVar.length,
      por_metodo: porMetodo,
      resultado: Object.entries(resumir(ligadosFinais)).reduce<Record<string, number>>((m, [k, n]) => {
        const chave = k === "nao:variacao_sem_candidato" || k === "nao:sem_familia" ? "um_produto_so_na_api_ok" : k;
        m[chave] = (m[chave] ?? 0) + n;
        return m;
      }, {}),
      lista: ligadosFinais.filter((x) => x.r.status === "ligaria" || (x.r.status === "nao" && [
        "produto_api_em_duas_variacoes", "variacao_com_varios_candidatos", "produto_api_disputado",
      ].includes((x.r as { motivo: string }).motivo))).slice(0, 80).map(detalhe),
    },
  };
}

async function salvarRelatorio(supa: Supa, relatorio: Record<string, unknown>) {
  const agora = new Date().toISOString();
  const { error } = await supa.from("c7_sync_state")
    .update({ ultimo_diagnostico: relatorio, ultimo_diagnostico_em: agora, updated_at: agora })
    .eq("id", 1);
  return error?.message ?? null;
}

async function autorizado(req: Request, supa: Supa): Promise<boolean> {
  const tokenUnico = (req.headers.get("x-c7-diagnostico-token") ?? "").trim();
  if (tokenUnico) return consumirTokenDiagnostico(supa, tokenUnico);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const { data } = await supa.auth.getUser(token);
  const userId = data?.user?.id;
  if (!userId) return false;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: userId });
  return isAdmin === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const inicio = Date.now();
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  if (!(await autorizado(req, supa))) return json({ error: "Acesso restrito" }, 403);

  const body = (await req.json().catch(() => ({}))) as { order_id?: string; pular_cotacao?: boolean; modo?: string };
  const soFotos = body.modo === "fotos";
  const soVariacoes = body.modo === "variacoes";
  const avisos: string[] = [];
  const semTempo = () => Date.now() - inicio > ORCAMENTO_MS;

  try {
    // ---- 1. Carteira (só leitura)
    const carteira = soFotos || soVariacoes ? { ok: true as const, status: 200, dados: null, erro: undefined } : await c7Fetch<Record<string, unknown>>("/carteira");
    if (!carteira.ok && (carteira.status === 401 || carteira.status === 403)) {
      const falha = { ok: false, gerado_em: new Date().toISOString(), etapa: "chave", status: carteira.status, erro: carteira.erro };
      await salvarRelatorio(supa, falha);
      return json(falha, 200);
    }

    // ---- 2. Catálogo inteiro da API
    const api = await listarProdutosC7();
    if (!api.completa) avisos.push(`Listagem da API incompleta: ${api.produtos.length}/${api.total} (${api.erro?.codigo ?? "?"})`);
    const idx = indexarC7(api.produtos);

    // ---- 3. Lista pública da C7 Drop (nome e preço por slug, só para sugestão na revisão)
    const drop = soVariacoes ? { porSlug: new Map<string, DropLista>(), completa: true } : await listaC7Drop();
    if (!drop.completa) avisos.push("Lista pública da C7 Drop incompleta");

    // ---- 4. Catálogo Velo (c7drop), com o GTIN e o SKU gravados pelo scraper
    let temColunaSku = true;
    const colunasBase = "external_id,title,cost_price,stock_quantity,is_active,is_blocked,variants,c7drop_id,gtin,images";
    let velo: VeloProduto[];
    try {
      velo = await lerTudo<VeloProduto>(supa, (from, to) =>
        supa.from("catalog_products").select(colunasBase + ",c7_sku,c7_link_status,c7_product_id,c7_link_method")
          .eq("source", "c7drop").order("external_id").range(from, to)
      );
    } catch (e) {
      // Antes da migration 0094_c7_sku_ligacao a coluna c7_sku não existe.
      if (!/c7_sku/.test(e instanceof Error ? e.message : String(e))) throw e;
      temColunaSku = false;
      avisos.push("Coluna c7_sku ainda não existe: ligação por SKU só pelas variações");
      velo = await lerTudo<VeloProduto>(supa, (from, to) =>
        supa.from("catalog_products").select(colunasBase)
          .eq("source", "c7drop").order("external_id").range(from, to)
      );
    }
    const veloAtivos = velo.filter((p) => p.is_active !== false);
    if (soVariacoes) {
      const variacoes = await etapaVariacoes(velo, api.produtos, inicio + ORCAMENTO_MS - 10_000);
      const curto = {
        ok: true,
        modo: "variacoes",
        gerado_em: new Date().toISOString(),
        duracao_s: Math.round((Date.now() - inicio) / 1000),
        avisos,
        api: { total: api.total, lidos: api.produtos.length, completa: api.completa },
        ligacao_por_variacao: variacoes,
      };
      const err = await salvarRelatorio(supa, curto);
      if (err) curto.avisos.push(`Relatório não foi salvo em c7_sync_state: ${err}`);
      console.log("[c7-api-diagnostico] variacoes", JSON.stringify({ revisao: variacoes.revisao.resultado, ligados: variacoes.ligados_com_variacoes_sem_ligacao.resultado }));
      return json(curto);
    }
    const paraLigar = (p: VeloProduto): ProdutoVeloParaLigar => ({
      external_id: p.external_id,
      gtin: p.gtin,
      sku: p.c7_sku ?? null,
      skus_variacoes: variantesDe(p.variants)
        .filter((v) => !ehVariacaoDeFaixa(v.name, v.value))
        .map((v) => (typeof v.sku === "string" ? v.sku : null)),
    });
    const entradas = veloAtivos.map(paraLigar);
    const repetidos = repetidosNaVelo(entradas);

    // ---- 5. Ligação simulada (nada é gravado): só GTIN e SKU
    type Ligado = { p: VeloProduto; api: C7Produto; metodo: string };
    let ligados: Ligado[] = [];
    const revisao: Array<{ p: VeloProduto; motivo: string }> = [];
    veloAtivos.forEach((p, i) => {
      const r = ligarProduto(entradas[i], idx, repetidos);
      if (r.status === "ligado") ligados.push({ p, api: idx.porId.get(r.c7_product_id)!, metodo: r.metodo });
      else revisao.push({ p, motivo: drop.porSlug.has(p.external_id) || !drop.completa ? r.motivo : "slug_nao_existe_mais_na_c7drop" });
    });
    // Um produto da API não pode ligar com dois produtos Velo: os dois vão para revisão.
    const usoApi = new Map<string, number>();
    for (const l of ligados) usoApi.set(l.api.id, (usoApi.get(l.api.id) ?? 0) + 1);
    const apiDuplicada = [...usoApi.values()].filter((n) => n > 1).length;
    for (const l of ligados) if ((usoApi.get(l.api.id) ?? 0) > 1) revisao.push({ p: l.p, motivo: "produto_api_ligado_a_mais_de_um_velo" });
    ligados = ligados.filter((l) => (usoApi.get(l.api.id) ?? 0) <= 1);

    const porMetodo: Record<string, number> = {};
    for (const l of ligados) porMetodo[l.metodo] = (porMetodo[l.metodo] ?? 0) + 1;
    const porMotivo: Record<string, number> = {};
    for (const r of revisao) porMotivo[r.motivo] = (porMotivo[r.motivo] ?? 0) + 1;
    let comSugestaoPorNome = 0;
    const exemplosRevisao = revisao.map((r) => {
      const d = drop.porSlug.get(r.p.external_id);
      const sugestao = d ? sugerirPorNome(d.name, num(d.price), idx) : null;
      if (sugestao) comSugestaoPorNome++;
      return { produto: r.p.external_id, titulo: r.p.title, motivo: r.motivo, gtin: r.p.gtin ?? null, sku: r.p.c7_sku ?? null, sugestao_por_nome: sugestao };
    });

    // ---- 5b. GTIN e SKU são únicos dos dois lados?
    const contar = (valores: string[]) => {
      const m = new Map<string, number>();
      for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
      const rep = [...m].filter(([, n]) => n > 1);
      return { com_valor: valores.length, distintos: m.size, valores_repetidos: rep.length, itens_com_valor_repetido: rep.reduce((a, [, n]) => a + n, 0) };
    };
    const gtinsVelo = entradas.map((e) => gtinValido(e.gtin)).filter((g): g is string => !!g);
    const gtinsApi = api.produtos.map((p) => gtinValido(p.gtin)).filter((g): g is string => !!g);
    const skusVelo = entradas.flatMap((e) => skusDoProdutoVelo(e));
    const unicidade = {
      gtin_velo: { ...contar(gtinsVelo), encontrados_na_api: new Set(gtinsVelo.filter((g) => idx.porGtin.has(g))).size },
      gtin_api: contar(gtinsApi),
      sku_velo_produto_e_variacoes: { ...contar(skusVelo), encontrados_na_api: new Set(skusVelo.filter((s) => idx.porSku.has(s))).size },
      sku_api_ambiguos: [...idx.porSku.values()].filter((ids) => ids.size > 1).length,
      velo_com_c7_sku: temColunaSku ? entradas.filter((e) => e.sku).length : null,
      exemplos_gtin_repetido_na_velo: [...repetidos.gtins].slice(0, 5).map((g) => ({
        gtin: g,
        produtos: entradas.filter((e) => gtinValido(e.gtin) === g).slice(0, 4).map((e) => e.external_id),
      })),
    };

    // ---- 5c. Rodada C: ligação por foto + nome dos que ficaram em revisão
    // Depois da rodada B a ligação está gravada: usa o banco (revisão = ativos com
    // c7_link_status 'revisao'; API livre = produto que nenhuma linha usa, ativa
    // ou não). Sem nada gravado, cai na simulação acima.
    const temLigacaoGravada = velo.some((p) => p.c7_link_status === "ligado");
    const revisaoFotos = temLigacaoGravada
      ? veloAtivos.filter((p) => p.c7_link_status === "revisao")
      : revisao.map((r) => r.p);
    const idsApiUsados = temLigacaoGravada
      ? new Set(velo.map((p) => p.c7_product_id).filter((id): id is string => !!id))
      : new Set(ligados.map((l) => l.api.id));
    const apiLivres = api.produtos.filter((p) => !idsApiUsados.has(p.id));
    const prazoFotos = soFotos ? inicio + ORCAMENTO_MS : Math.min(inicio + ORCAMENTO_MS - 60_000, Date.now() + 25_000);
    let ligacaoPorFoto: Record<string, unknown>;
    try {
      ligacaoPorFoto = { base: temLigacaoGravada ? "banco" : "simulacao", ...(await etapaFotos(revisaoFotos, apiLivres, prazoFotos)) };
    } catch (e) {
      ligacaoPorFoto = { erro: e instanceof Error ? e.message : String(e) };
    }
    // Produtos da API que a Velo não tem: a API traz o que é preciso para criá-los?
    let perfilCriar: Record<string, unknown>;
    try {
      perfilCriar = perfilParaCriar(apiLivres, api.produtos);
    } catch (e) {
      perfilCriar = { erro: e instanceof Error ? e.message : String(e) };
    }
    if (soFotos) {
      const curto = {
        ok: true,
        modo: "fotos",
        gerado_em: new Date().toISOString(),
        duracao_s: Math.round((Date.now() - inicio) / 1000),
        avisos,
        api: { total: api.total, lidos: api.produtos.length, completa: api.completa },
        ligacao: { velo_ativos: veloAtivos.length, ligados: ligados.length, por_metodo: porMetodo, em_revisao: revisao.length, por_motivo: porMotivo, api_duplicada: apiDuplicada },
        ligacao_por_foto: ligacaoPorFoto,
        perfil_para_criar: perfilCriar,
      };
      const err = await salvarRelatorio(supa, curto);
      if (err) curto.avisos.push(`Relatório não foi salvo em c7_sync_state: ${err}`);
      console.log("[c7-api-diagnostico] fotos", JSON.stringify({ ligariam: ligacaoPorFoto.ligariam, duracao_s: curto.duracao_s }));
      return json(curto);
    }

    // ---- 6. Variações
    const varStats = { velo_total: 0, faixa_ignoradas: 0, ligadas_por_sku: 0, ligadas_por_nome: 0, sem_ligacao: 0, produtos_api_com_variacao_de_faixa: 0 };
    const exemplosVarSemLigacao: unknown[] = [];
    for (const l of ligados) {
      const vs = variantesDe(l.p.variants);
      for (const r of ligarVariacoes(vs, l.api)) {
        varStats.velo_total++;
        if (r.falsa) varStats.faixa_ignoradas++;
        else if (r.metodo === "sku") varStats.ligadas_por_sku++;
        else if (r.metodo === "nome") varStats.ligadas_por_nome++;
        else {
          varStats.sem_ligacao++;
          if (exemplosVarSemLigacao.length < 8) {
            exemplosVarSemLigacao.push({
              produto: l.p.external_id,
              velo: { name: vs[r.indice]?.name, value: vs[r.indice]?.value, sku: vs[r.indice]?.sku ?? null },
              api: opcoesReais(l.api).slice(0, 6).map((o) => `${o.dimensao}: ${o.nome}${o.sku ? ` (${o.sku})` : ""}`),
            });
          }
        }
      }
    }
    for (const p of api.produtos) {
      if ((p.variacoes ?? []).some((v) => (v.opcoes ?? []).some((o) => ehVariacaoDeFaixa(v.nome, o.nome)))) varStats.produtos_api_com_variacao_de_faixa++;
    }

    // ---- 7. Teste com 5 produtos ligados: ids, SKU, GTIN e preço por faixa
    // (C7 Drop × API). Mostra se algum id da C7 Drop bate com a API e qual
    // faixa de preço da C7 Drop é o preço que a API devolve.
    const testeIds: unknown[] = [];
    const ordem = { gtin_sku: 0, gtin: 1, sku: 2 } as Record<string, number>;
    const candidatosTeste = [...ligados]
      .sort((a, b) => (ordem[a.metodo] ?? 9) - (ordem[b.metodo] ?? 9) || (opcoesReais(b.api).length > 0 ? 1 : 0) - (opcoesReais(a.api).length > 0 ? 1 : 0))
      .slice(0, 5);
    for (const l of candidatosTeste) {
      if (semTempo()) break;
      const d = await dropJson<DropDetalhe>(`/api/products/${encodeURIComponent(l.p.external_id)}`);
      const opcoes = opcoesReais(l.api);
      const idsOpcoesApi = new Set(opcoes.map((o) => o.id));
      const skusOpcoesApi = new Set(opcoes.map((o) => normTexto(o.sku)).filter(Boolean));
      const precoApi = num(l.api.preco);
      const porFaixa: Record<string, { variacoes: number; ids_iguais_a_api: number; skus_iguais_a_api: number; precos: number[]; preco_igual_ao_da_api: boolean }> = {};
      for (const v of d?.variants ?? []) {
        if (ehVariacaoDeFaixa(v.name, v.value)) continue;
        const t = (v.tier ?? "SEM_FAIXA").toUpperCase();
        porFaixa[t] ??= { variacoes: 0, ids_iguais_a_api: 0, skus_iguais_a_api: 0, precos: [], preco_igual_ao_da_api: false };
        const f = porFaixa[t];
        f.variacoes++;
        if (v.id && idsOpcoesApi.has(v.id)) f.ids_iguais_a_api++;
        if (v.sku && skusOpcoesApi.has(normTexto(v.sku))) f.skus_iguais_a_api++;
        const pr = num(v.price);
        if (pr !== null) {
          if (f.precos.length < 3) f.precos.push(pr);
          if (precoApi !== null && Math.abs(pr - precoApi) < 0.01) f.preco_igual_ao_da_api = true;
        }
      }
      testeIds.push({
        produto: l.p.external_id,
        metodo: l.metodo,
        id_c7drop: l.p.c7drop_id ?? d?.id ?? null,
        id_api: l.api.id,
        ids_iguais: !!(l.p.c7drop_id ?? d?.id) && (l.p.c7drop_id ?? d?.id) === l.api.id,
        sku_c7drop: d?.sku ?? l.p.c7_sku ?? null,
        sku_api: l.api.sku ?? null,
        gtin_velo: l.p.gtin ?? null,
        gtin_api: l.api.gtin ?? null,
        preco_api: precoApi,
        preco_promocional_api: num(l.api.preco_promocional),
        custo_velo: l.p.cost_price,
        opcoes_api: opcoes.length,
        variacoes_c7drop_por_faixa: porFaixa,
      });
    }

    // ---- 8. Preço API × custo Velo
    const faixas: Record<string, number> = {};
    const razoes: number[] = [];
    const maioresDiferencas: Array<{ produto: string; titulo: string | null; custo_velo: number; preco_api: number; diferenca_pct: number }> = [];
    let comPromocional = 0;
    for (const l of ligados) {
      const custo = Number(l.p.cost_price ?? 0);
      const precoApi = Number(l.api.preco ?? 0);
      if (Number(l.api.preco_promocional ?? 0) > 0) comPromocional++;
      if (custo <= 0 || precoApi <= 0) continue;
      const razao = precoApi / custo;
      razoes.push(razao);
      const f = faixaRazao(razao);
      faixas[f] = (faixas[f] ?? 0) + 1;
      maioresDiferencas.push({ produto: l.p.external_id, titulo: l.p.title, custo_velo: custo, preco_api: precoApi, diferenca_pct: r2((razao - 1) * 100) });
    }
    maioresDiferencas.sort((a, b) => Math.abs(b.diferenca_pct) - Math.abs(a.diferenca_pct));
    // Variação com preço próprio na API (o bug do SanDisk): quantas existem.
    let produtosComPrecoPorVariacao = 0;
    for (const l of ligados) {
      const precos = new Set(opcoesReais(l.api).map((o) => num(o.preco)).filter((n): n is number => n !== null && n > 0));
      if (precos.size > 1) produtosComPrecoPorVariacao++;
    }

    // ---- 9. Estoque API × Velo
    const estoque = { velo_com_estoque_api_zerado: 0, velo_zerado_api_com_estoque: 0, ambos_com_estoque: 0, ambos_zerados: 0, velo_estoque_padrao_100: 0, api_status_nao_ativo_mas_velo_ativo: 0 };
    const exemplosEstoque: unknown[] = [];
    for (const l of ligados) {
      const v = Number(l.p.stock_quantity ?? 0);
      const qtd = Number(l.api.estoque?.quantidade ?? 0);
      const aTem = l.api.estoque?.disponivel !== false && qtd > 0;
      if (v === 100) estoque.velo_estoque_padrao_100++;
      if (v > 0 && !aTem) {
        estoque.velo_com_estoque_api_zerado++;
        if (exemplosEstoque.length < 8) exemplosEstoque.push({ produto: l.p.external_id, velo: v, api: qtd, status_api: l.api.status });
      } else if (v <= 0 && aTem) estoque.velo_zerado_api_com_estoque++;
      else if (v > 0 && aTem) estoque.ambos_com_estoque++;
      else estoque.ambos_zerados++;
      if (l.api.status && l.api.status !== "ATIVO") estoque.api_status_nao_ativo_mas_velo_ativo++;
    }

    // ---- 10. Perfil da API
    const statusApi: Record<string, number> = {};
    let comGtin = 0, comSku = 0, comVariacaoReal = 0, opcoesSemSku = 0, opcoesTotal = 0;
    for (const p of api.produtos) {
      statusApi[p.status ?? "?"] = (statusApi[p.status ?? "?"] ?? 0) + 1;
      if (gtinValido(p.gtin)) comGtin++;
      if (p.sku) comSku++;
      const ops = opcoesReais(p);
      if (ops.length > 0) comVariacaoReal++;
      opcoesTotal += ops.length;
      opcoesSemSku += ops.filter((o) => !o.sku).length;
    }
    const idsApiLigados = new Set(ligados.map((l) => l.api.id));
    const apiSemVelo = api.produtos.filter((p) => !idsApiLigados.has(p.id));

    // ---- 11. Anúncios que apontam para produto inexistente / fora da API
    let anuncios: Record<string, unknown> = { pulado: "sem tempo" };
    if (!semTempo()) {
      const pubs = await lerTudo<{ catalog_product_id: string }>(supa, (from, to) =>
        supa.from("user_publications").select("catalog_product_id")
          .in("status", ["active", "published"]).not("catalog_product_id", "is", null)
          .order("id").range(from, to)
      );
      const todosCatalogo = await lerTudo<{ external_id: string; source: string; is_active: boolean | null }>(supa, (from, to) =>
        supa.from("catalog_products").select("external_id,source,is_active").order("external_id").range(from, to)
      );
      const catalogo = new Map(todosCatalogo.map((c) => [c.external_id, c]));
      const ligadoPorSlug = new Set(ligados.map((l) => l.p.external_id));
      let semProduto = 0, produtoInativo = 0, c7SemApi = 0, outraFonte = 0;
      const slugsSemProduto = new Set<string>();
      for (const pub of pubs) {
        const c = catalogo.get(pub.catalog_product_id);
        if (!c) { semProduto++; slugsSemProduto.add(pub.catalog_product_id); continue; }
        if (c.source !== "c7drop") { outraFonte++; continue; }
        if (c.is_active === false) produtoInativo++;
        else if (!ligadoPorSlug.has(pub.catalog_product_id)) c7SemApi++;
      }
      anuncios = {
        ativos: pubs.length,
        apontam_para_produto_que_nao_existe: semProduto,
        produtos_distintos_que_nao_existem: slugsSemProduto.size,
        apontam_para_produto_c7_inativo: produtoInativo,
        apontam_para_produto_c7_ativo_sem_ligacao_na_api: c7SemApi,
        de_outra_fonte: outraFonte,
      };
    }

    // ---- 12. Três cotações de um pedido real (não cobram)
    let cotacoes: Record<string, unknown> = { pulado: body.pular_cotacao ? "pular_cotacao no body" : "sem tempo" };
    if (!body.pular_cotacao && !semTempo()) {
      cotacoes = await rodarCotacoes(supa, body.order_id ?? null, ligados);
    }

    const relatorio = {
      ok: true,
      gerado_em: new Date().toISOString(),
      duracao_s: Math.round((Date.now() - inicio) / 1000),
      avisos,
      carteira: carteira.ok ? carteira.dados : { erro: carteira.erro },
      api: {
        total_informado: api.total,
        lidos: api.produtos.length,
        listagem_completa: api.completa,
        status: statusApi,
        com_gtin_pct: pct(comGtin, api.produtos.length),
        com_sku_pct: pct(comSku, api.produtos.length),
        com_variacao_real: comVariacaoReal,
        opcoes_de_variacao: opcoesTotal,
        opcoes_sem_sku: opcoesSemSku,
        produtos_que_a_velo_nao_tem: apiSemVelo.length,
        produtos_que_a_velo_nao_tem_ativos_com_estoque: apiSemVelo.filter((p) => p.status === "ATIVO" && Number(p.estoque?.quantidade ?? 0) > 0).length,
      },
      c7drop_publica: { produtos: drop.porSlug.size, lista_completa: drop.completa },
      velo: { produtos_c7drop: velo.length, ativos: veloAtivos.length },
      ligacao: {
        ligados: ligados.length,
        ligados_pct: pct(ligados.length, veloAtivos.length),
        por_metodo: porMetodo,
        revisao: revisao.length,
        revisao_por_motivo: porMotivo,
        produtos_api_ligados_a_mais_de_um_velo: apiDuplicada,
        revisao_com_sugestao_por_nome: comSugestaoPorNome,
        exemplos_revisao: exemplosRevisao.slice(0, 15),
      },
      unicidade,
      variacoes: { ...varStats, exemplos_sem_ligacao: exemplosVarSemLigacao },
      teste_ids_5_produtos: testeIds,
      preco: {
        comparados: razoes.length,
        mediana_preco_api_sobre_custo_velo: razoes.length ? r2(mediana(razoes)!) : null,
        faixas,
        com_preco_promocional_na_api: comPromocional,
        produtos_com_preco_diferente_por_variacao: produtosComPrecoPorVariacao,
        maiores_diferencas: maioresDiferencas.slice(0, 10),
      },
      estoque: { ...estoque, exemplos_velo_com_estoque_api_zerado: exemplosEstoque },
      ligacao_por_foto: ligacaoPorFoto,
      perfil_para_criar: perfilCriar,
      anuncios,
      cotacoes,
    };

    const salvarErr = await salvarRelatorio(supa, relatorio);
    if (salvarErr) relatorio.avisos.push(`Relatório não foi salvo em c7_sync_state: ${salvarErr}`);

    console.log("[c7-api-diagnostico]", JSON.stringify({ ligacao: relatorio.ligacao.por_metodo, preco: relatorio.preco.faixas, duracao_s: relatorio.duracao_s }));
    return json(relatorio);
  } catch (e) {
    const falha = e instanceof C7SemChave
      ? { ok: false, gerado_em: new Date().toISOString(), etapa: "chave", erro: "C7_API_KEY não configurada", avisos }
      : { ok: false, gerado_em: new Date().toISOString(), erro: e instanceof Error ? e.message : String(e), avisos };
    console.error("[c7-api-diagnostico] erro:", falha.erro);
    await salvarRelatorio(supa, falha).catch(() => null);
    return json(falha, e instanceof C7SemChave ? 200 : 500);
  }
});

type PedidoDrop = {
  id: string;
  ml_order_id: string | null;
  etiqueta_ml_url: string | null;
  c7drop_product_url: string | null;
  sku_c7drop: string | null;
  quantidade: number | null;
};

async function rodarCotacoes(
  supa: Supa,
  orderId: string | null,
  ligados: Array<{ p: VeloProduto; api: C7Produto }>,
): Promise<Record<string, unknown>> {
  const porSlug = new Map(ligados.map((l) => [l.p.external_id, l.api]));
  let q = supa.from("dropship_orders")
    .select("id,ml_order_id,etiqueta_ml_url,c7drop_product_url,sku_c7drop,quantidade")
    .not("ml_order_id", "is", null)
    .not("etiqueta_ml_url", "is", null)
    .not("c7drop_product_url", "is", null);
  q = orderId ? q.eq("id", orderId) : q.order("created_at", { ascending: false }).limit(40);
  const { data, error } = await q;
  if (error) return { erro: error.message };

  let escolhido: { pedido: PedidoDrop; produto: C7Produto } | null = null;
  for (const pedido of (data ?? []) as PedidoDrop[]) {
    const slug = /\/produto\/([^/?#]+)/.exec(pedido.c7drop_product_url ?? "")?.[1];
    const produto = slug ? porSlug.get(decodeURIComponent(slug)) : undefined;
    if (produto) { escolhido = { pedido, produto }; break; }
  }
  if (!escolhido) return { erro: "nenhum pedido recente com etiqueta e produto ligado à API" };

  const { pedido, produto } = escolhido;
  const { data: ordem } = await supa.from("orders").select("raw").eq("ml_order_id", pedido.ml_order_id).maybeSingle();
  // deno-lint-ignore no-explicit-any -- payload cru do Mercado Livre
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  const raw = (ordem?.raw ?? null) as any;
  const envioId = raw?.shipping?.id ?? raw?.shipment?.id ?? null;
  const formaEnvio = raw?.shipping?.logistic_type ?? null;

  const opcoes = opcoesReais(produto);
  let variacaoId: string | undefined;
  let comoEscolheuVariacao = "produto_sem_variacao";
  if (opcoes.length > 0) {
    const porSku = opcoes.find((o) => o.sku && pedido.sku_c7drop && o.sku.toLowerCase() === pedido.sku_c7drop.toLowerCase());
    variacaoId = (porSku ?? opcoes[0]).id;
    comoEscolheuVariacao = porSku ? "sku_do_pedido" : "primeira_opcao_so_para_cotar";
  }
  const qtd = Math.max(1, Number(pedido.quantidade ?? 1));
  const item = { produto_id: produto.id, quantidade: qtd, ...(variacaoId ? { variacao_id: variacaoId } : {}) };
  const base: C7NovoPedido = { marketplace: "mercadolivre", pedido_externo: String(pedido.ml_order_id), itens: [item] };
  const opcaoEscolhida = opcoes.find((o) => o.id === variacaoId);
  const precoEsperado = Number(opcaoEscolhida?.preco ?? produto.preco ?? 0);

  const variantes: Array<[string, C7NovoPedido | null]> = [
    ["so_envio_id", envioId ? { ...base, envio_id: String(envioId) } : null],
    ["so_etiqueta_url", { ...base, etiqueta_url: String(pedido.etiqueta_ml_url) }],
    ["envio_id_e_etiqueta_url", envioId ? { ...base, envio_id: String(envioId), etiqueta_url: String(pedido.etiqueta_ml_url) } : null],
  ];
  const resultados: Record<string, unknown> = {};
  for (const [nome, corpo] of variantes) {
    if (!corpo) { resultados[nome] = { pulado: "pedido sem envio_id no ML" }; continue; }
    const r = await cotarPedidoC7(corpo);
    if (!r.ok) { resultados[nome] = { status: r.status, erro: r.erro }; continue; }
    const c = r.dados;
    resultados[nome] = {
      status: r.status,
      subtotal: c.subtotal,
      taxa_flex: c.taxa_flex,
      total: c.total,
      preco_unitario: c.itens?.[0]?.preco_unitario ?? null,
      esperado_preco_api_x_qtd: r2(precoEsperado * qtd),
      sobra_total_menos_subtotal_menos_flex: r2(Number(c.total ?? 0) - Number(c.subtotal ?? 0) - Number(c.taxa_flex ?? 0)),
      saldo_suficiente: c.saldo_suficiente,
      dentro_do_limite: c.dentro_do_limite,
    };
  }
  return {
    pedido: { dropship_order: sufixo(pedido.id, 8), venda_ml: sufixo(pedido.ml_order_id) },
    forma_de_envio_ml: formaEnvio,
    produto_api: produto.id,
    quantidade: qtd,
    variacao: comoEscolheuVariacao,
    preco_api_unitario: precoEsperado,
    resultados,
  };
}
