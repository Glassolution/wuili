// c7-sync-catalogo
// ----------------
// Sincroniza o catálogo Velo com a API da C7 Integra (rodada B, 18/12/2026).
//
// Modos (body { modo }):
//  • incremental (cron a cada 10 min): só produtos alterados desde a última
//    rodada (`atualizado_desde`, com 5 min de folga).
//  • completo (cron diário de madrugada, e sozinho se nunca rodou ou se o
//    último tem mais de 30 h): lista a API inteira, liga os produtos novos
//    (só gtin / gtin_sku / sku; o resto fica em revisão e segue no scraper),
//    atualiza todos os ligados e tira do ar (is_active = false) os ligados que
//    sumiram da API — só quando a listagem é completa e confiável.
//
// O que é gravado em cada produto ligado: regras em _shared/c7Sync.ts (custo =
// preço da API, preço por variação, revisão acima de 30%, trava de preços em
// massa, PAUSADO/ESGOTADO = estoque zero).
//
// Preço: só com c7_sync_state.usar_preco_vip ligado (Etapa 2). Desligado
// (padrão), a sync cuida só de estoque, ativo/inativo e ligação; o custo é o
// DROPSHIPPING que o scraper grava.
//
// Trava de estoque em massa: se mais de 100 ligados, ou mais de 15% deles,
// passam de "com estoque" para zero (ou saem do ar) na mesma rodada, é tratado
// como erro da C7: esses estoques ficam como estavam, não vão ao ml-sync-stock
// e os admins são avisados. Não conta produto que ainda não passou pela sync
// (a 1ª sincronização zera ~344 de propósito). Depois, os produtos que mudaram vão
// para o ml-sync-stock, que repassa ao Mercado Livre.
//
// Reserva: 3 falhas seguidas da API → c7_sync_state.reserva_ativa = true e
// aviso ao admin; o scraper volta a atualizar estoque dos ligados. A primeira
// rodada boa desliga a reserva e avisa.
//
// Modo "fotos" ({"modo":"fotos"}, cron diário próprio): liga por foto + nome os
// produtos em revisão (ativos) aos produtos da API que ninguém ligou. Compara o
// nome do arquivo e o conteúdo (SHA-256) das 2 primeiras fotos de cada lado; só
// grava se TODAS as fotos foram comparadas no prazo (senão não liga nada e
// tenta na próxima). Grava c7_link_method = 'foto' (migration 0097) e aplica o
// produto da API com as mesmas regras da sync.
//
// Ligação por variação (18/12/2026): um produto Velo pode estar ligado a
// vários produtos da API, um por variação (variants[].c7_product_id; o
// c7_product_id do produto é o da 1ª variação e c7_product_ids tem todos). O
// estoque de cada variação vem do seu produto, o do produto é a soma, e ele só
// sai do ar quando todas saem. O modo "fotos" também liga por variação (método
// 'variacao') quando todas as variações casam 1 para 1, ou a maioria casa e o
// resto não existe na API (essas ficam com estoque 0).
//
// Modo "criar" ({"modo":"criar","simular":true|false}, Rodada 4): cria no catálogo,
// com external_id "c7-<id>" e já ligados (c7_link_method = 'api'), os produtos da
// API que nenhum produto Velo usa. Sem variações reais nesta etapa. Grava só com
// c7_sync_state.criar_produtos_api ligado; simular só conta e mostra exemplos.
// Regras em _shared/c7Criar.ts (mesmas travas do scraper).
//
// Categorias (28/12/2026): toda rodada classifica quem está com category_regra vazia
// ou de versão antiga (regra em _shared/categoriasVelo.ts). Só grava category,
// c7_category, etiqueta e category_regra. {"modo":"categorias"} faz só isso.
//
// Quem pode chamar: cron (x-cron-secret de cron_tokens 'c7-sync-catalogo' ou
// LOVABLE_CRON_SECRET), service role, ou admin logado.
// Na API da C7 só faz GET /produtos. Nunca compra nem gera PIX.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { linhaDoProdutoApi, motivoParaNaoCriar, PREFIXO_API } from "../_shared/c7Criar.ts";
import { colunasDeCategoria, REGRA_CATEGORIAS } from "../_shared/categoriasVelo.ts";
import { autoFixProduct, complianceColumns } from "../_shared/ml-compliance-precheck.ts";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { C7SemChave, c7Fetch, listarProdutosC7 } from "../_shared/c7Api.ts";
import {
  type C7Produto,
  ehVariacaoDeFaixa,
  indexarC7,
  ligarProduto,
  ligarVariacoes,
  type ProdutoVeloParaLigar,
  repetidosNaVelo,
  type VarianteVelo,
} from "../_shared/c7Link.ts";
import {
  afetouUmaLinha,
  type Atualizacao,
  calcularAtualizacao,
  calcularAtualizacaoPorVariacao,
  FILTRO_NAO_LIGADO,
  type LinhaCatalogo,
  listagemConfiavel,
  podeLigarSozinho,
  travaEmMassa,
  travaEstoqueEmMassa,
} from "../_shared/c7Sync.ts";
import {
  type ApiParaVariacao,
  aplicarEscolhas,
  idsApiDoProduto,
  ligadoPorVariacao,
  ligarPorVariacao,
  principalDe,
  type ResultadoVariacao,
  variacoesReais,
} from "../_shared/c7Variacao.ts";
import { type ApiParaFoto, hashesDasFotos, imagensDaApi, imagensVelo, ligarPorFoto, urlsParaHash, type VeloParaFoto } from "../_shared/c7Foto.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const FOLGA_CURSOR_MS = 5 * 60_000;
const COMPLETO_VENCIDO_MS = 30 * 3600_000;
const ORCAMENTO_MS = 115_000;
/** Modo fotos: baixa ~1.000 imagens; usa quase todo o limite da Edge Function. */
const ORCAMENTO_FOTOS_MS = 135_000;
/** Na incremental, no máximo isto de GET /produtos/{id} avulsos por rodada. */
const MAX_BUSCAS_AVULSAS = 40;
const TRAVA_EXECUCAO_MS = 3 * 60_000;
const FALHAS_PARA_RESERVA = 3;
const CONCORRENCIA_ESCRITA = 8;
const METODOS_GRAVAVEIS = new Set(["gtin", "gtin_sku", "sku"]);

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

type Linha = LinhaCatalogo & {
  title: string | null;
  gtin: string | null;
  c7_sku: string | null;
  c7_product_id: string | null;
  c7_link_status: string | null;
  c7_desligado_em: string | null;
  c7_sincronizado_em: string | null;
};
type Estado = {
  cursor_atualizado_desde: string | null;
  falhas_seguidas: number;
  reserva_ativa: boolean;
  ultimo_completo_em: string | null;
  total_api_ultimo_completo: number | null;
  precos_liberados_ate: string | null;
  trava_precos_desde: string | null;
  estoque_liberado_ate: string | null;
  trava_estoque_desde: string | null;
  alertas_enviados: Record<string, string> | null;
};

const COLUNAS_LINHA =
  "external_id,title,cost_price,stock_quantity,is_active,variants,gtin,c7_sku,c7_product_id,c7_link_status,c7_preco_revisao,c7_ausente_desde,c7_sincronizado_em,c7_desligado_em";

function lerVariantes(raw: unknown): VarianteVelo[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return []; }
  }
  return Array.isArray(v) ? (v as VarianteVelo[]) : [];
}

async function emLotes<T>(itens: T[], limite: number, fn: (t: T) => Promise<void>, prazo: number): Promise<boolean> {
  let i = 0;
  let semTempo = false;
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (i < itens.length) {
      if (Date.now() > prazo) { semTempo = true; return; }
      await fn(itens[i++]);
    }
  }));
  return !semTempo;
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

async function autorizado(req: Request, supa: Supa): Promise<boolean> {
  const segredo = (req.headers.get("x-cron-secret") ?? "").trim();
  if (segredo) {
    const { data } = await supa.from("cron_tokens").select("token").eq("name", "c7-sync-catalogo").maybeSingle();
    if (data?.token && data.token === segredo) return true;
  }
  try {
    if (Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null) return true;
  } catch { /* sem segredo de cron configurado */ }
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  const { data } = await supa.auth.getUser(token);
  if (!data?.user?.id) return false;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: data.user.id });
  return isAdmin === true;
}

/** Aviso dentro do app para todos os admins, no máximo 1 vez a cada `horas` por chave. */
async function avisarAdmins(supa: Supa, estado: Estado, chave: string, horas: number, titulo: string, mensagem: string) {
  const enviados = { ...(estado.alertas_enviados ?? {}) };
  const ultimo = enviados[chave] ? Date.parse(enviados[chave]) : 0;
  if (Date.now() - ultimo < horas * 3600_000) return;
  const { data: admins } = await supa.from("profiles").select("user_id").eq("is_admin", true);
  const linhas = (admins ?? []).map((a: { user_id: string }) => ({
    user_id: a.user_id,
    title: titulo,
    message: mensagem,
    type: "warning",
    metadata: { origem: "c7-sync-catalogo", chave },
  }));
  if (linhas.length > 0) {
    const { error } = await supa.from("notifications").insert(linhas);
    if (error) console.error("[c7-sync] aviso ao admin falhou:", error.message);
  }
  enviados[chave] = new Date().toISOString();
  estado.alertas_enviados = enviados;
  await supa.from("c7_sync_state").update({ alertas_enviados: enviados }).eq("id", 1);
}

function emSegundoPlano(tarefa: Promise<unknown>) {
  const seguro = tarefa.catch((e) => console.error("[c7-sync] tarefa em segundo plano falhou:", e));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(seguro);
}

/** Repassa ao Mercado Livre só os anúncios dos produtos que mudaram. */
function acionarSyncDeEstoque(externalIds: string[]) {
  if (externalIds.length === 0) return;
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-sync-stock`;
  const chave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  emSegundoPlano(fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ externalIds }),
  }).then((r) => r.text()));
}

type OptsAtualizacao = { travaPrecos: boolean; travaEstoque?: boolean; agora: string; usarPrecoApi?: boolean };

/** Atualização de um ligado: por variação (vários produtos da API) ou pelo produto único. */
function atualizarLinha(l: Linha, apis: Map<string, C7Produto>, opts: OptsAtualizacao): Atualizacao {
  if (ligadoPorVariacao(l.variants)) return calcularAtualizacaoPorVariacao(l, apis, opts);
  return calcularAtualizacao(l, apis.get(l.c7_product_id!)!, opts);
}

/** Variações reais (2+) e nenhuma delas ligada: candidato à ligação por variação. */
function semLigacaoDeVariacao(variantsRaw: unknown): boolean {
  const vs = lerVariantes(variantsRaw);
  const reais = variacoesReais(vs);
  return reais.length >= 2 && reais.every((r) => !vs[r.indice].c7_variation_id && !vs[r.indice].c7_product_id);
}

/** Busca na API os produtos que não vieram na listagem (sync incremental de quem é ligado por variação). */
async function buscarFaltantes(ids: string[], destino: Map<string, C7Produto>, prazo: number): Promise<Set<string>> {
  const falhou = new Set<string>();
  for (const id of ids.slice(0, MAX_BUSCAS_AVULSAS)) {
    if (Date.now() > prazo) { falhou.add(id); continue; }
    const r = await c7Fetch<C7Produto>(`/produtos/${encodeURIComponent(id)}`);
    if (r.ok && r.dados && (r.dados as C7Produto).id === id) destino.set(id, r.dados as C7Produto);
    else falhou.add(id);
  }
  for (const id of ids.slice(MAX_BUSCAS_AVULSAS)) falhou.add(id);
  return falhou;
}

/**
 * Põe a categoria da Velo em quem ainda não tem a regra atual. Na primeira vez guarda em
 * c7_category o nome que veio da C7. Um erro aqui nunca derruba a sync de estoque.
 */
async function classificarCategorias(supa: Supa, prazo: number): Promise<Record<string, unknown>> {
  type LinhaCat = { id: string; title: string | null; category: string | null; c7_category: string | null; ml_category_id: string | null; category_regra: number | null };
  try {
    const linhas = await lerTudo<LinhaCat>((from, to) =>
      supa.from("catalog_products").select("id,title,category,c7_category,ml_category_id,category_regra")
        .eq("source", "c7drop").or(`category_regra.is.null,category_regra.neq.${REGRA_CATEGORIAS}`).order("id").range(from, to)
    );
    // Mesmo resultado vai num update só: ~1.500 produtos viram ~150 chamadas.
    const grupos = new Map<string, { patch: ReturnType<typeof colunasDeCategoria>; ids: string[] }>();
    for (const l of linhas) {
      const patch = colunasDeCategoria({
        titulo: l.title,
        mlCategoryId: l.ml_category_id,
        c7Categoria: l.category_regra === null ? l.category : l.c7_category,
      });
      const chave = JSON.stringify(patch);
      const g = grupos.get(chave) ?? { patch, ids: [] };
      g.ids.push(l.id);
      grupos.set(chave, g);
    }
    const lotes = [...grupos.values()].flatMap((g) =>
      Array.from({ length: Math.ceil(g.ids.length / 100) }, (_, i) => ({ patch: g.patch, ids: g.ids.slice(i * 100, i * 100 + 100) }))
    );
    let classificados = 0, falhas = 0;
    await emLotes(lotes, CONCORRENCIA_ESCRITA, async ({ patch, ids }) => {
      const { error } = await supa.from("catalog_products").update(patch).in("id", ids);
      if (error) { falhas += ids.length; console.error("[c7-sync] categorias:", error.message); return; }
      classificados += ids.length;
    }, prazo);
    return { pendentes: linhas.length, classificados, falhas };
  } catch (e) {
    const erro = e instanceof Error ? e.message : String(e);
    console.error("[c7-sync] categorias:", erro);
    return { erro };
  }
}

/** Modo "fotos": ver o cabeçalho. Não mexe em falhas/reserva/cursor. */
// ── modo "criar" (Rodada 4): produtos da API que a Velo ainda não tem ───────
// {"modo":"criar","simular":true} só conta e mostra exemplos. Sem simular, grava
// apenas com c7_sync_state.criar_produtos_api ligado. Nunca mexe em produto que
// já existe: insere c7-<id> com ignoreDuplicates.
const MAX_CRIAR_POR_RODADA = 200;

async function criarProdutosDaApi(supa: Supa, agora: string, simular: boolean, ligado: boolean, prazo: number): Promise<Record<string, unknown>> {
  if (!simular && !ligado) return { ok: false, erro: "criar_produtos_api desligado: rode com simular" };
  const lista = await listarProdutosC7({});
  if (!lista.completa) return { ok: false, erro: "listagem da API incompleta; nada criado" };
  type LinhaUso = { external_id: string; c7_product_id: string | null; variants: unknown };
  const todos = await lerTudo<LinhaUso>((from, to) =>
    supa.from("catalog_products").select("external_id,c7_product_id,variants").eq("source", "c7drop").order("external_id").range(from, to)
  );
  const usados = new Set<string>();
  for (const l of todos) for (const id of idsApiDoProduto(l.c7_product_id, l.variants)) usados.add(id);
  const jaCriados = new Set(todos.map((l) => l.external_id).filter((e) => e.startsWith(PREFIXO_API)));
  const fora: Record<string, number> = {};
  const criar: C7Produto[] = [];
  for (const p of lista.produtos) {
    const m = motivoParaNaoCriar(p, usados, jaCriados);
    if (m) fora[m] = (fora[m] ?? 0) + 1;
    else criar.push(p);
  }
  const linhas = criar.map((p) => {
    const l = linhaDoProdutoApi(p, agora);
    const corrigido = autoFixProduct({ title: l.title as string, description: l.description as string | null, images: l.images });
    return { ...l, title: corrigido.title, description: corrigido.description, ...complianceColumns(corrigido.result, agora) };
  });
  const resumoCriar = {
    api_total: lista.produtos.length,
    para_criar: linhas.length,
    bloqueados: linhas.filter((l) => l.is_blocked === true).length,
    fora,
    campos_da_api: Object.keys((lista.produtos[0] ?? {}) as Record<string, unknown>).sort(),
    exemplos: linhas.slice(0, 5).map((l) => ({
      external_id: l.external_id, title: l.title, custo: l.cost_price, sugerido: l.suggested_price, estoque: l.stock_quantity,
      categoria: l.category, marca: l.brand, fotos: (l.images as string[]).length, bloqueado: l.is_blocked, tem_descricao: !!l.description,
    })),
  };
  if (simular) return { ok: true, simulado: true, ...resumoCriar };
  let criados = 0;
  const lote = linhas.slice(0, MAX_CRIAR_POR_RODADA);
  for (let i = 0; i < lote.length && Date.now() < prazo; i += 50) {
    const { data, error } = await supa.from("catalog_products")
      .upsert(lote.slice(i, i + 50), { onConflict: "source,external_id", ignoreDuplicates: true }).select("external_id");
    if (error) return { ok: false, erro: `catalog_products: ${error.message}`, criados, ...resumoCriar };
    criados += data?.length ?? 0;
  }
  return { ok: true, criados, restam: Math.max(0, linhas.length - criados), ...resumoCriar };
}

async function ligarPorFotos(supa: Supa, agora: string, prazo: number, usarPrecoApi: boolean): Promise<Record<string, unknown>> {
  const lista = await listarProdutosC7({});
  if (!lista.completa) return { ok: false, erro: "listagem da API incompleta; nada ligado" };
  const idx = indexarC7(lista.produtos);

  type LinhaFoto = Linha & { images: unknown };
  const todos = await lerTudo<LinhaFoto>((from, to) =>
    supa.from("catalog_products").select(`${COLUNAS_LINHA},images`)
      .eq("source", "c7drop").not("c7_link_status", "is", null).order("external_id").range(from, to)
  );
  // Dono de cada produto da API (o principal e os das variações).
  const dono = new Map<string, string>();
  for (const l of todos) for (const id of idsApiDoProduto(l.c7_product_id, l.variants)) dono.set(id, l.external_id);
  const revisao = todos.filter((l) => l.c7_link_status === "revisao" && l.is_active === true && !l.c7_product_id && podeLigarSozinho(l));
  const ligadosSemVar = todos.filter((l) => l.c7_link_status === "ligado" && semLigacaoDeVariacao(l.variants));

  const velos: VeloParaFoto[] = revisao.map((l) => ({ external_id: l.external_id, title: l.title, images: imagensVelo(l.images), cost_price: l.cost_price }));
  const livresDe = () => lista.produtos.filter((p) => !dono.has(p.id));
  const apis: ApiParaFoto[] = livresDe()
    .map((p) => ({ id: p.id, nome: p.nome, imagens: imagensDaApi(p).urls, preco: typeof p.preco === "number" ? p.preco : null }));

  // Hash das fotos de todos os envolvidos (foto e variação usam o mesmo cálculo).
  const urls = new Set(urlsParaHash(velos, apis));
  for (const l of ligadosSemVar) {
    imagensVelo(l.images).slice(0, 2).forEach((u) => urls.add(u));
    for (const id of idsApiDoProduto(l.c7_product_id, l.variants)) {
      const p = idx.porId.get(id);
      if (p) imagensDaApi(p).urls.slice(0, 2).forEach((u) => urls.add(u));
    }
  }
  const h = await hashesDasFotos([...urls], prazo - 30_000);
  const resumo: Record<string, unknown> = {
    modo: "fotos", revisao_ativos: velos.length, api_sem_ligacao: apis.length, ligados_com_variacoes_sem_ligacao: ligadosSemVar.length,
    imagens: urls.size, hashes: h.hashes.size, falhas_hash: h.falhas, comparacao_completa: h.completo,
  };
  if (!h.completo) return { ok: true, ...resumo, ligados: 0, ligados_por_variacao: 0, aviso: "nem todas as fotos foram comparadas no prazo; nada ligado" };

  // ---- a) foto + nome (produto inteiro)
  const r = ligarPorFoto(velos, apis, h.hashes);
  const porId = new Map(revisao.map((l) => [l.external_id, l]));
  const mudaram: string[] = [];
  const jaLigados = new Set<string>();
  let ligados = 0, naoGravados = 0;
  await emLotes(r.ligados, CONCORRENCIA_ESCRITA, async (lig) => {
    const l = porId.get(lig.external_id);
    const api = idx.porId.get(lig.c7_product_id);
    if (!l || !api || dono.has(api.id)) { naoGravados++; return; }
    const vs = lerVariantes(l.variants);
    const lv = ligarVariacoes(vs, api);
    const variants = vs.map((v, i) => (lv[i]?.c7_variation_id ? { ...v, c7_variation_id: lv[i].c7_variation_id } : v));
    const a = calcularAtualizacao({ ...l, variants }, api, { travaPrecos: false, agora, usarPrecoApi });
    const { data, error } = await supa.from("catalog_products").update({
      variants,
      ...a.patch,
      c7_product_id: api.id, c7_product_ids: [api.id], c7_link_status: "ligado", c7_link_method: "foto", c7_linked_at: agora,
      c7_sincronizado_em: agora, updated_at: agora,
    }).eq("source", "c7drop").eq("external_id", l.external_id).is("c7_desligado_em", null).or(FILTRO_NAO_LIGADO).select("external_id");
    if (error || !afetouUmaLinha(data)) {
      naoGravados++;
      console.error(`[c7-sync fotos] ${l.external_id} não gravado: ${error?.message ?? "0 linhas"}`);
      return;
    }
    dono.set(api.id, l.external_id);
    jaLigados.add(l.external_id);
    ligados++;
    if (a.mudouParaMl) mudaram.push(l.external_id);
  }, prazo);

  // ---- b) por variação: em revisão com 2+ variações reais e ligados a um produto só sem variação ligada.
  const livresVar: ApiParaVariacao[] = livresDe().map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
  const alvos = [
    ...revisao.filter((l) => !jaLigados.has(l.external_id) && variacoesReais(lerVariantes(l.variants)).length >= 2),
    ...ligadosSemVar,
  ];
  const resultados = alvos.map((l) => {
    const proprios = idsApiDoProduto(l.c7_product_id, l.variants).map((id) => idx.porId.get(id))
      .filter((p): p is C7Produto => !!p).map((p) => ({ produto: p, imagens: imagensDaApi(p).urls }));
    const res: ResultadoVariacao = ligarPorVariacao(
      { external_id: l.external_id, title: l.title, gtin: l.gtin, images: imagensVelo(l.images), variants: lerVariantes(l.variants) },
      [...livresVar, ...proprios],
      h.hashes,
    );
    return { l, res };
  });
  // Produto da API pedido por dois produtos Velo: nenhum dos dois liga.
  const pedidos = new Map<string, number>();
  for (const { res } of resultados) {
    if (res.status === "ligaria") for (const id of new Set(res.variacoes.map((v) => v.c7_product_id))) pedidos.set(id, (pedidos.get(id) ?? 0) + 1);
  }
  const motivosVar: Record<string, number> = {};
  const aGravar: Array<{ l: LinhaFoto; res: Extract<ResultadoVariacao, { status: "ligaria" }> }> = [];
  for (const { l, res } of resultados) {
    let motivo: string | null = null;
    if (res.status !== "ligaria") motivo = res.status === "nao" ? res.motivo : res.status;
    else if (res.variacoes.some((v) => (pedidos.get(v.c7_product_id) ?? 0) > 1)) motivo = "produto_api_disputado";
    if (motivo) motivosVar[motivo] = (motivosVar[motivo] ?? 0) + 1;
    else aGravar.push({ l, res: res as Extract<ResultadoVariacao, { status: "ligaria" }> });
  }
  let ligadosPorVariacao = 0, comSemPar = 0;
  await emLotes(aGravar, CONCORRENCIA_ESCRITA, async ({ l, res }) => {
    const ids = [...new Set(res.variacoes.map((v) => v.c7_product_id))];
    if (ids.some((id) => dono.has(id) && dono.get(id) !== l.external_id)) { naoGravados++; return; }
    const variants = aplicarEscolhas(lerVariantes(l.variants), res.variacoes);
    const principal = principalDe(res.variacoes)!;
    const a = calcularAtualizacaoPorVariacao({ ...l, variants }, idx.porId, { travaPrecos: false, agora, usarPrecoApi });
    let q = supa.from("catalog_products").update({
      variants,
      ...a.patch,
      c7_product_id: principal, c7_product_ids: ids, c7_link_status: "ligado", c7_link_method: "variacao", c7_linked_at: agora,
      c7_sincronizado_em: agora, updated_at: agora,
    }).eq("source", "c7drop").eq("external_id", l.external_id);
    // Só grava se o produto ainda está como foi lido.
    q = l.c7_link_status === "ligado" ? q.eq("c7_link_status", "ligado").eq("c7_product_id", l.c7_product_id) : q.is("c7_desligado_em", null).or(FILTRO_NAO_LIGADO);
    const { data, error } = await q.select("external_id");
    if (error || !afetouUmaLinha(data)) {
      naoGravados++;
      console.error(`[c7-sync variação] ${l.external_id} não gravado: ${error?.message ?? "0 linhas"}`);
      return;
    }
    for (const id of ids) dono.set(id, l.external_id);
    ligadosPorVariacao++;
    if (res.sem_par.length > 0) comSemPar++;
    mudaram.push(l.external_id);
  }, prazo);

  acionarSyncDeEstoque(mudaram);
  return {
    ok: true, ...resumo, ligados, nao_gravados: naoGravados, nao_ligados: r.motivos,
    por_caminho: r.ligados.reduce<Record<string, number>>((m, x) => ({ ...m, [x.por]: (m[x.por] ?? 0) + 1 }), {}),
    variacao: { avaliados: alvos.length, ligados: ligadosPorVariacao, com_variacao_sem_par: comSemPar, nao_ligados: motivosVar },
    enviados_ao_ml_sync_stock: mudaram.length,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const inicio = Date.now();
  const prazo = inicio + ORCAMENTO_MS;
  const agora = new Date(inicio).toISOString();
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  if (!(await autorizado(req, supa))) return json({ error: "Acesso restrito" }, 403);
  const body = (await req.json().catch(() => ({}))) as { modo?: string; simular?: boolean };

  // ---- Trava de execução (UPDATE atômico: só um passa)
  const { data: travou } = await supa.from("c7_sync_state")
    .update({ rodando_ate: new Date(inicio + TRAVA_EXECUCAO_MS).toISOString() })
    .eq("id", 1)
    .or(`rodando_ate.is.null,rodando_ate.lt."${agora}"`)
    .select("id");
  if (!Array.isArray(travou) || travou.length !== 1) return json({ ok: true, pulado: "outra rodada em andamento" });

  const resumo: Record<string, unknown> = { inicio: agora };
  try {
    const { data: est, error: estErr } = await supa.from("c7_sync_state")
      .select("cursor_atualizado_desde,falhas_seguidas,reserva_ativa,ultimo_completo_em,total_api_ultimo_completo,precos_liberados_ate,trava_precos_desde,estoque_liberado_ate,trava_estoque_desde,alertas_enviados")
      .eq("id", 1).single();
    if (estErr) throw new Error(`c7_sync_state: ${estErr.message}`);
    const estado = est as Estado;

    // Interruptor do custo VIP (0096). Sem a coluna, ou com erro, vale desligado:
    // a API não mexe em preço.
    const { data: chave, error: chaveErr } = await supa.from("c7_sync_state").select("usar_preco_vip").eq("id", 1).maybeSingle();
    const usarPrecoApi = !chaveErr && (chave as { usar_preco_vip?: boolean } | null)?.usar_preco_vip === true;
    resumo.usar_preco_vip = usarPrecoApi;

    resumo.categorias = await classificarCategorias(supa, inicio + 40_000);
    if (body.modo === "categorias") return json({ ok: true, categorias: resumo.categorias });

    if (body.modo === "criar") {
      const { data: flag } = await supa.from("c7_sync_state").select("criar_produtos_api").eq("id", 1).maybeSingle();
      const r = await criarProdutosDaApi(supa, agora, body.simular !== false, (flag as { criar_produtos_api?: boolean } | null)?.criar_produtos_api === true, inicio + ORCAMENTO_FOTOS_MS);
      console.log("[c7-sync criar]", JSON.stringify({ ...r, exemplos: undefined, campos_da_api: undefined }));
      return json(r);
    }

    if (body.modo === "fotos") {
      const r = await ligarPorFotos(supa, agora, inicio + ORCAMENTO_FOTOS_MS, usarPrecoApi);
      console.log("[c7-sync fotos]", JSON.stringify(r));
      return json(r);
    }

    const completoVencido = !estado.ultimo_completo_em || Date.now() - Date.parse(estado.ultimo_completo_em) > COMPLETO_VENCIDO_MS;
    const completo = body.modo === "completo" || completoVencido || !estado.cursor_atualizado_desde;
    resumo.modo = completo ? "completo" : "incremental";

    // ---- 1. Leitura da API
    const desde = completo ? undefined : new Date(Date.parse(estado.cursor_atualizado_desde!) - FOLGA_CURSOR_MS).toISOString();
    const lista = await listarProdutosC7(desde ? { atualizadoDesde: desde } : {});
    if (!lista.completa) {
      const falhas = (estado.falhas_seguidas ?? 0) + 1;
      const erro = `${lista.erro?.codigo ?? "listagem_incompleta"}: ${lista.erro?.mensagem ?? `${lista.produtos.length}/${lista.total}`}`;
      const entrarReserva = falhas >= FALHAS_PARA_RESERVA && !estado.reserva_ativa;
      await supa.from("c7_sync_state").update({
        falhas_seguidas: falhas,
        ultimo_erro: erro,
        ultimo_erro_em: agora,
        ...(entrarReserva ? { reserva_ativa: true, reserva_desde: agora } : {}),
        updated_at: agora,
      }).eq("id", 1);
      if (entrarReserva) {
        await avisarAdmins(supa, estado, "reserva_ligada", 1, "API da C7 fora: reserva ligada",
          `A API da C7 falhou ${falhas} vezes seguidas (${erro}). O scraper voltou a atualizar o estoque dos produtos ligados até a API voltar.`);
      }
      return json({ ok: false, falhas_seguidas: falhas, reserva: entrarReserva || estado.reserva_ativa, erro }, 200);
    }
    if (estado.reserva_ativa) {
      await avisarAdmins(supa, estado, "reserva_desligada", 1, "API da C7 voltou",
        "A API da C7 voltou a responder. A reserva (scraper) foi desligada e a sincronização voltou ao normal.");
    }
    const idx = indexarC7(lista.produtos);
    resumo.api_lidos = lista.produtos.length;

    // ---- 2. Linhas do catálogo envolvidas
    let linhas: Linha[];
    if (completo) {
      linhas = await lerTudo<Linha>((from, to) =>
        supa.from("catalog_products").select(COLUNAS_LINHA).eq("source", "c7drop").order("external_id").range(from, to)
      );
    } else {
      const ids = lista.produtos.map((p) => p.id);
      const porExt = new Map<string, Linha>();
      for (let i = 0; i < ids.length; i += 200) {
        const fatia = ids.slice(i, i + 200);
        // c7_product_ids (0098) acha também quem é ligado por variação; sem a coluna, só pelo principal.
        let { data, error } = await supa.from("catalog_products").select(COLUNAS_LINHA)
          .eq("source", "c7drop").eq("c7_link_status", "ligado").overlaps("c7_product_ids", fatia);
        if (error && /c7_product_ids/.test(error.message)) {
          ({ data, error } = await supa.from("catalog_products").select(COLUNAS_LINHA)
            .eq("source", "c7drop").eq("c7_link_status", "ligado").in("c7_product_id", fatia));
        }
        if (error) throw new Error(error.message);
        for (const l of (data ?? []) as Linha[]) porExt.set(l.external_id, l);
      }
      linhas = [...porExt.values()];
    }

    // Produtos da API de quem é ligado por variação: na incremental, os que não
    // vieram na listagem são buscados um a um; se falhar, o produto fica para a
    // próxima rodada (nunca zera estoque por falta de leitura).
    const mapaApi = new Map(idx.porId);
    const adiados = new Set<string>();
    if (!completo) {
      const faltam = new Set<string>();
      for (const l of linhas) {
        if (!ligadoPorVariacao(l.variants)) continue;
        for (const id of idsApiDoProduto(l.c7_product_id, l.variants)) if (!mapaApi.has(id)) faltam.add(id);
      }
      const falhou = await buscarFaltantes([...faltam], mapaApi, prazo - 40_000);
      for (const l of linhas) {
        if (ligadoPorVariacao(l.variants) && idsApiDoProduto(l.c7_product_id, l.variants).some((id) => falhou.has(id))) adiados.add(l.external_id);
      }
      resumo.buscas_avulsas = { pedidas: faltam.size, falharam: falhou.size, produtos_adiados: adiados.size };
    }
    // Presente na API: produto único → o seu; por variação → pelo menos um (completo) ou todos lidos (incremental).
    const presente = (l: Linha) => {
      if (!ligadoPorVariacao(l.variants)) return !!l.c7_product_id && idx.porId.has(l.c7_product_id);
      if (adiados.has(l.external_id)) return false;
      return idsApiDoProduto(l.c7_product_id, l.variants).some((id) => mapaApi.has(id));
    };

    // ---- 3. Ligação dos produtos novos (só no completo)
    let novosLigados = 0, novosRevisao = 0, ligacoesNaoGravadas = 0;
    const recemLigados = new Set<string>();
    const variacoesNovas = new Set<string>();
    if (completo) {
      const entrada = (l: Linha): ProdutoVeloParaLigar => ({
        external_id: l.external_id,
        gtin: l.gtin,
        sku: l.c7_sku,
        skus_variacoes: lerVariantes(l.variants).filter((v) => !ehVariacaoDeFaixa(v.name, v.value))
          .map((v) => (typeof v.sku === "string" ? v.sku : null)),
      });
      const repetidos = repetidosNaVelo(linhas.map(entrada));
      const usados = new Set(linhas.filter((l) => l.c7_link_status === "ligado").flatMap((l) => idsApiDoProduto(l.c7_product_id, l.variants)));
      const candidatos = new Map<string, Array<{ l: Linha; metodo: string }>>();
      const paraRevisao: Linha[] = [];
      for (const l of linhas) {
        if (!podeLigarSozinho(l)) continue; // já ligado, ou desligado pelo admin
        const r = ligarProduto(entrada(l), idx, repetidos);
        if (r.status === "ligado" && METODOS_GRAVAVEIS.has(r.metodo) && !usados.has(r.c7_product_id)) {
          const lista2 = candidatos.get(r.c7_product_id) ?? [];
          lista2.push({ l, metodo: r.metodo });
          candidatos.set(r.c7_product_id, lista2);
        } else if (l.c7_link_status !== "revisao") {
          paraRevisao.push(l);
        }
      }
      const gravar: Array<{ l: Linha; apiId: string; metodo: string }> = [];
      for (const [apiId, lista2] of candidatos) {
        if (lista2.length === 1) gravar.push({ l: lista2[0].l, apiId, metodo: lista2[0].metodo });
        else for (const c of lista2) if (c.l.c7_link_status !== "revisao") paraRevisao.push(c.l);
      }
      await emLotes(gravar, CONCORRENCIA_ESCRITA, async ({ l, apiId, metodo }) => {
        const api = idx.porId.get(apiId)!;
        const vs = lerVariantes(l.variants);
        const lig = ligarVariacoes(vs, api);
        const variants = vs.map((v, i) => (lig[i]?.c7_variation_id ? { ...v, c7_variation_id: lig[i].c7_variation_id } : v));
        // Casa NULL e 'revisao' (ver FILTRO_NAO_LIGADO) e só conta se gravou de verdade.
        const { data, error } = await supa.from("catalog_products").update({
          c7_product_id: apiId, c7_product_ids: [apiId], c7_link_status: "ligado", c7_link_method: metodo, c7_linked_at: agora, variants,
        }).eq("source", "c7drop").eq("external_id", l.external_id).is("c7_desligado_em", null).or(FILTRO_NAO_LIGADO).select("external_id");
        if (error || !afetouUmaLinha(data)) {
          ligacoesNaoGravadas++;
          console.error(`[c7-sync] ligação ${l.external_id} não gravada: ${error?.message ?? "0 linhas"}`);
          return;
        }
        recemLigados.add(l.external_id);
        l.c7_product_id = apiId;
        l.c7_link_status = "ligado";
        l.variants = variants;
        novosLigados++;
      }, prazo);
      await emLotes(paraRevisao, CONCORRENCIA_ESCRITA, async (l) => {
        const { data, error } = await supa.from("catalog_products").update({ c7_link_status: "revisao" })
          .eq("source", "c7drop").eq("external_id", l.external_id).is("c7_product_id", null).select("external_id");
        if (!error && afetouUmaLinha(data)) novosRevisao++;
      }, prazo);
      // Ligados antigos com variação ainda sem id: tenta ligar a variação.
      for (const l of linhas) {
        if (l.c7_link_status !== "ligado" || !l.c7_product_id || ligadoPorVariacao(l.variants)) continue;
        const antes = JSON.stringify(l.variants ?? null);
        const api = idx.porId.get(l.c7_product_id);
        if (!api) continue;
        const vs = lerVariantes(l.variants);
        if (!vs.some((v) => !v.c7_variation_id && !ehVariacaoDeFaixa(v.name, v.value))) continue;
        const lig = ligarVariacoes(vs, api);
        l.variants = vs.map((v, i) => (!v.c7_variation_id && lig[i]?.c7_variation_id ? { ...v, c7_variation_id: lig[i].c7_variation_id } : v));
        if (JSON.stringify(l.variants) !== antes) variacoesNovas.add(l.external_id);
      }
    }
    resumo.novos_ligados = novosLigados;
    resumo.novos_em_revisao = novosRevisao;
    resumo.ligacoes_nao_gravadas = ligacoesNaoGravadas;

    // ---- 4. Atualização dos ligados presentes na API
    const ligados = linhas.filter((l) => l.c7_link_status === "ligado" && presente(l));
    // A trava em massa só olha produtos cujo custo já veio da API: na primeira
    // sincronização o custo sai da faixa DROPSHIPPING (scraper) para a do plano,
    // e isso é esperado, não é "preço mudando de uma vez".
    // Recém-ligado nesta rodada nunca conta como já sincronizado (a 1ª sync com bug
    // carimbou c7_sincronizado_em em produtos que não ficaram ligados).
    const jaSincronizado = (l: Linha) => !!l.c7_sincronizado_em && !recemLigados.has(l.external_id);
    const variacoes = ligados.filter(jaSincronizado)
      .map((l) => atualizarLinha(l, mapaApi, { travaPrecos: false, agora, usarPrecoApi }).variacaoCusto);
    const massa = travaEmMassa(variacoes);
    const liberado = estado.precos_liberados_ate ? Date.parse(estado.precos_liberados_ate) > Date.now() : false;
    const travaPrecos = massa.travar && !liberado;
    resumo.trava_precos = { ligada: travaPrecos, mudando: massa.mudando, avaliados: massa.avaliados, liberado };

    // Trava de estoque em massa. Conta os já sincronizados que zeram ou saem do
    // ar, mais (no completo) os que sumiram da API ainda com estoque.
    const tinhaEstoque = (l: Linha) => Number(l.stock_quantity ?? 0) > 0 && l.is_active !== false;
    const sumidosCandidatos = completo
      ? linhas.filter((l) => l.c7_link_status === "ligado" && l.c7_product_id && !l.c7_ausente_desde &&
        !idsApiDoProduto(l.c7_product_id, l.variants).some((id) => idx.porId.has(id)))
      : [];
    const zerando = ligados.filter(jaSincronizado)
      .filter((l) => atualizarLinha(l, mapaApi, { travaPrecos: false, agora, usarPrecoApi }).zerou).length
      + sumidosCandidatos.filter((l) => jaSincronizado(l) && tinhaEstoque(l)).length;
    let totalLigados = linhas.filter((l) => l.c7_link_status === "ligado").length;
    if (!completo) {
      const { count } = await supa.from("catalog_products").select("external_id", { count: "exact", head: true })
        .eq("source", "c7drop").eq("c7_link_status", "ligado");
      totalLigados = count ?? 0;
    }
    const estoqueLiberado = estado.estoque_liberado_ate ? Date.parse(estado.estoque_liberado_ate) > Date.now() : false;
    const travaEstoque = travaEstoqueEmMassa(zerando, totalLigados) && !estoqueLiberado;
    resumo.trava_estoque = { ligada: travaEstoque, zerando, total_ligados: totalLigados, liberado: estoqueLiberado };

    const mudaram = new Set<string>();
    const revisoesNovas: Array<{ produto: string; titulo: string | null; variacao: string | null; custo_atual: number; custo_api: number }> = [];
    let gravados = 0, custosSegurados = 0, emRevisao = 0, comPrecoPorVariacao = 0, estoquesSegurados = 0;
    const atualizacoes = ligados.map((l) => {
      const a = atualizarLinha(l, mapaApi, {
        travaPrecos: travaPrecos && jaSincronizado(l),
        usarPrecoApi,
        travaEstoque: travaEstoque && jaSincronizado(l),
        agora,
      });
      // Id de variação recém-ligado precisa ser gravado mesmo sem outra mudança.
      if (variacoesNovas.has(l.external_id) && !("variants" in a.patch)) a.patch.variants = l.variants;
      return { l, a };
    });
    for (const { l, a } of atualizacoes) {
      if (a.custoSegurado) custosSegurados++;
      if (a.estoqueSegurado) estoquesSegurados++;
      if (a.precoPorVariacao) comPrecoPorVariacao++;
      if (a.revisao) {
        emRevisao++;
        if (a.revisao.detectado_em === agora) revisoesNovas.push({ produto: l.external_id, titulo: l.title, variacao: a.revisao.variacao ?? null, custo_atual: a.revisao.custo_atual, custo_api: a.revisao.custo_api });
      }
    }
    // Grava também quem nunca foi carimbado, para as travas passarem a contar o produto.
    const comMudanca = atualizacoes.filter(({ l, a }) => Object.keys(a.patch).length > 0 || !l.c7_sincronizado_em);
    const terminou = await emLotes(comMudanca, CONCORRENCIA_ESCRITA, async ({ l, a }) => {
      const { error } = await supa.from("catalog_products").update({ ...a.patch, c7_sincronizado_em: agora, updated_at: agora })
        .eq("source", "c7drop").eq("external_id", l.external_id);
      if (error) { console.error(`[c7-sync] atualização ${l.external_id}: ${error.message}`); return; }
      gravados++;
      if (a.mudouParaMl) mudaram.add(l.external_id);
    }, prazo);

    // ---- 5. Ligados que sumiram da API (só no completo, com listagem confiável)
    let tiradosDoAr = 0;
    const confiavel = completo && listagemConfiavel(lista.total, lista.completa, estado.total_api_ultimo_completo);
    if (confiavel && terminou && !travaEstoque) {
      const sumidos = sumidosCandidatos;
      await emLotes(sumidos, CONCORRENCIA_ESCRITA, async (l) => {
        const { error } = await supa.from("catalog_products").update({ is_active: false, c7_ausente_desde: agora, updated_at: agora })
          .eq("source", "c7drop").eq("external_id", l.external_id);
        if (!error) { tiradosDoAr++; mudaram.add(l.external_id); }
      }, prazo);
    }

    // ---- 6. Avisos ao admin
    if (revisoesNovas.length > 0) {
      const lista3 = revisoesNovas.slice(0, 10).map((r) => `• ${r.titulo ?? r.produto}${r.variacao ? ` (${r.variacao})` : ""}: custo atual R$ ${r.custo_atual.toFixed(2)} × API R$ ${r.custo_api.toFixed(2)}`).join("\n");
      await avisarAdmins(supa, estado, "revisao_preco", 0, `C7: ${revisoesNovas.length} custo(s) com diferença acima de 30%`,
        `Estes custos NÃO foram atualizados e estão em revisão:\n${lista3}${revisoesNovas.length > 10 ? `\n… e mais ${revisoesNovas.length - 10}.` : ""}\nAumento acima de 60% não é comprado pela API até você conferir em Admin › Ligação C7 › Para conferir.`);
    }
    if (travaPrecos) {
      await avisarAdmins(supa, estado, "trava_precos", 6, "C7: muitos preços mudaram de uma vez",
        `${massa.mudando} de ${massa.avaliados} produtos mudaram de custo mais de ${Math.round(0.08 * 100)}% na mesma rodada (fim do plano VIP?). Nenhum custo foi atualizado; o estoque segue normal. Para aceitar os preços novos, peça à Lovable: UPDATE c7_sync_state SET precos_liberados_ate = now() + interval '1 day'.`);
    }

    if (travaEstoque) {
      await avisarAdmins(supa, estado, "trava_estoque", 6, "C7: muitos produtos zeraram de uma vez",
        `${zerando} de ${totalLigados} produtos ligados passaram de "com estoque" para zero na mesma rodada (erro da C7?). Esses estoques NÃO foram zerados e nenhum anúncio foi pausado por isso; custo e o resto seguem normais. Se o zerado for real, peça à Lovable: UPDATE c7_sync_state SET estoque_liberado_ate = now() + interval '1 hour'.`);
    }

    // ---- 7. Estado e repasse ao Mercado Livre
    const maiorAtualizado = lista.produtos.reduce<string | null>((m, p) => (p.atualizado_em && (!m || p.atualizado_em > m) ? p.atualizado_em : m), null);
    const novoCursor = completo
      ? (terminou ? agora : estado.cursor_atualizado_desde)
      // Trava de estoque ligada: o cursor fica parado para a próxima rodada ver os mesmos produtos.
      : (terminou && !travaEstoque ? (maiorAtualizado && maiorAtualizado > (estado.cursor_atualizado_desde ?? "") ? maiorAtualizado : estado.cursor_atualizado_desde) : estado.cursor_atualizado_desde);
    Object.assign(resumo, {
      ligados_na_rodada: ligados.length,
      gravados,
      em_revisao_de_preco: emRevisao,
      revisoes_novas: revisoesNovas.length,
      custos_segurados: custosSegurados,
      estoques_segurados: estoquesSegurados,
      com_preco_por_variacao: comPrecoPorVariacao,
      tirados_do_ar: tiradosDoAr,
      listagem_confiavel: confiavel,
      terminou,
      enviados_ao_ml_sync_stock: mudaram.size,
      duracao_s: Math.round((Date.now() - inicio) / 1000),
    });
    await supa.from("c7_sync_state").update({
      falhas_seguidas: 0,
      ...(estado.reserva_ativa ? { reserva_ativa: false, reserva_desde: null } : {}),
      cursor_atualizado_desde: novoCursor,
      ultimo_sucesso_em: agora,
      trava_precos_desde: travaPrecos ? (estado.trava_precos_desde ?? agora) : null,
      trava_estoque_desde: travaEstoque ? (estado.trava_estoque_desde ?? agora) : null,
      ...(completo && terminou ? { ultimo_completo_em: agora, total_api_ultimo_completo: lista.total } : {}),
      ultimo_resumo: resumo,
      updated_at: agora,
    }).eq("id", 1);

    acionarSyncDeEstoque([...mudaram]);
    console.log("[c7-sync]", JSON.stringify(resumo));
    return json({ ok: true, resumo });
  } catch (e) {
    const erro = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-sync] erro:", erro);
    await supa.from("c7_sync_state").update({ ultimo_erro: erro, ultimo_erro_em: agora, ultimo_resumo: { ...resumo, erro } }).eq("id", 1);
    return json({ ok: false, erro }, 500);
  } finally {
    await supa.from("c7_sync_state").update({ rodando_ate: null }).eq("id", 1);
  }
});
