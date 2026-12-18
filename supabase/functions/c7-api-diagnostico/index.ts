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
//                  pular_cotacao?: boolean }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { C7SemChave, c7Fetch, cotarPedidoC7, listarProdutosC7, type C7NovoPedido } from "../_shared/c7Api.ts";
import {
  type C7Produto,
  ehVariacaoDeFaixa,
  gtinValido,
  indexarC7,
  ligarProduto,
  ligarVariacoes,
  opcoesReais,
  type VarianteVelo,
} from "../_shared/c7Link.ts";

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
const MAX_DETALHES_GTIN = 120; // detalhes da C7 Drop só para quem não ligou pelo id
const ORCAMENTO_MS = 130_000;

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
type Supa = any;

type DropLista = { id: string; slug: string; name: string; price: number | string | null; stock: number | null };
type DropVariante = { id?: string; name?: string; value?: string; tier?: string; price?: number | string | null; sku?: string | null };
type DropDetalhe = { id: string; slug: string; gtin?: string | null; variants?: DropVariante[] };

type VeloProduto = {
  external_id: string;
  title: string | null;
  cost_price: number | null;
  stock_quantity: number | null;
  is_active: boolean | null;
  is_blocked: boolean | null;
  variants: unknown;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const sufixo = (s: string | null | undefined, n = 6) => (s ? `…${String(s).slice(-n)}` : null);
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

async function mapPool<T, R>(itens: T[], limite: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(itens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, async () => {
    while (i < itens.length) {
      const idx = i++;
      out[idx] = await fn(itens[idx]);
    }
  }));
  return out;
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

  const body = (await req.json().catch(() => ({}))) as { order_id?: string; pular_cotacao?: boolean };
  const avisos: string[] = [];
  const semTempo = () => Date.now() - inicio > ORCAMENTO_MS;

  try {
    // ---- 1. Carteira (só leitura)
    const carteira = await c7Fetch<Record<string, unknown>>("/carteira");
    if (!carteira.ok && (carteira.status === 401 || carteira.status === 403)) {
      const falha = { ok: false, gerado_em: new Date().toISOString(), etapa: "chave", status: carteira.status, erro: carteira.erro };
      await salvarRelatorio(supa, falha);
      return json(falha, 200);
    }

    // ---- 2. Catálogo inteiro da API
    const api = await listarProdutosC7();
    if (!api.completa) avisos.push(`Listagem da API incompleta: ${api.produtos.length}/${api.total} (${api.erro?.codigo ?? "?"})`);
    const idx = indexarC7(api.produtos);

    // ---- 3. Lista pública da C7 Drop (id, nome e preço por slug)
    const drop = await listaC7Drop();
    if (!drop.completa) avisos.push("Lista pública da C7 Drop incompleta");

    // ---- 4. Catálogo Velo (c7drop)
    const velo = await lerTudo<VeloProduto>(supa, (from, to) =>
      supa.from("catalog_products")
        .select("external_id,title,cost_price,stock_quantity,is_active,is_blocked,variants")
        .eq("source", "c7drop").order("external_id").range(from, to)
    );
    const veloAtivos = velo.filter((p) => p.is_active !== false);

    // ---- 5. Ligação (simulada, nada é gravado)
    type Ligado = { p: VeloProduto; api: C7Produto; metodo: string };
    const ligados: Ligado[] = [];
    const revisao: Array<{ p: VeloProduto; motivo: string }> = [];
    const pendentesGtin: VeloProduto[] = [];
    for (const p of veloAtivos) {
      const d = drop.porSlug.get(p.external_id);
      const r = ligarProduto({ external_id: p.external_id, c7drop_id: d?.id, nome_c7: null }, idx);
      if (r.status === "ligado") ligados.push({ p, api: idx.porId.get(r.c7_product_id)!, metodo: r.metodo });
      else pendentesGtin.push(p);
    }
    // GTIN: só a C7 Drop detalhada tem; buscamos o detalhe só de quem sobrou.
    const amostraGtin = pendentesGtin.slice(0, MAX_DETALHES_GTIN);
    if (pendentesGtin.length > MAX_DETALHES_GTIN) {
      avisos.push(`GTIN conferido em ${MAX_DETALHES_GTIN} de ${pendentesGtin.length} produtos sem ligação por id`);
    }
    const detalhes = semTempo() ? [] : await mapPool(amostraGtin, 5, (p) => dropJson<DropDetalhe>(`/api/products/${encodeURIComponent(p.external_id)}`));
    const gtinPorSlug = new Map<string, string>();
    amostraGtin.forEach((p, i) => {
      const g = gtinValido(detalhes[i]?.gtin);
      if (g) gtinPorSlug.set(p.external_id, g);
    });
    const contagemGtin = new Map<string, number>();
    for (const g of gtinPorSlug.values()) contagemGtin.set(g, (contagemGtin.get(g) ?? 0) + 1);
    const gtinsRepetidos = new Set([...contagemGtin].filter(([, n]) => n > 1).map(([g]) => g));
    for (const p of pendentesGtin) {
      const d = drop.porSlug.get(p.external_id);
      const r = ligarProduto(
        { external_id: p.external_id, c7drop_id: null, gtin: gtinPorSlug.get(p.external_id) ?? null, nome_c7: d?.name ?? null, preco_c7: num(d?.price) },
        idx,
        gtinsRepetidos,
      );
      if (r.status === "ligado") ligados.push({ p, api: idx.porId.get(r.c7_product_id)!, metodo: r.metodo });
      else revisao.push({ p, motivo: d ? r.motivo : "slug_nao_existe_mais_na_c7drop" });
    }
    // Um produto da API não pode ligar com dois produtos Velo.
    const usoApi = new Map<string, number>();
    for (const l of ligados) usoApi.set(l.api.id, (usoApi.get(l.api.id) ?? 0) + 1);
    const apiDuplicada = [...usoApi.values()].filter((n) => n > 1).length;

    const porMetodo: Record<string, number> = {};
    for (const l of ligados) porMetodo[l.metodo] = (porMetodo[l.metodo] ?? 0) + 1;
    const porMotivo: Record<string, number> = {};
    for (const r of revisao) porMotivo[r.motivo] = (porMotivo[r.motivo] ?? 0) + 1;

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

    // ---- 7. Teste do id com 5 produtos (C7 Drop × API, inclusive variações)
    const testeIds: unknown[] = [];
    const candidatosTeste = ligados
      .filter((l) => l.metodo === "id" && opcoesReais(l.api).length > 0)
      .slice(0, 5);
    const comoComplemento = ligados.filter((l) => l.metodo === "id" && opcoesReais(l.api).length === 0);
    while (candidatosTeste.length < 5 && comoComplemento.length > 0) candidatosTeste.push(comoComplemento.shift()!);
    for (const l of candidatosTeste) {
      if (semTempo()) break;
      const d = await dropJson<DropDetalhe>(`/api/products/${encodeURIComponent(l.p.external_id)}`);
      const idsOpcoesApi = new Set(opcoesReais(l.api).map((o) => o.id));
      const variantesDrop = (d?.variants ?? []).filter((v) => !ehVariacaoDeFaixa(v.name, v.value));
      const porFaixa: Record<string, { ids_iguais_a_api: number; total: number; precos: number[] }> = {};
      for (const v of variantesDrop) {
        const t = (v.tier ?? "SEM_FAIXA").toUpperCase();
        porFaixa[t] ??= { ids_iguais_a_api: 0, total: 0, precos: [] };
        porFaixa[t].total++;
        if (v.id && idsOpcoesApi.has(v.id)) porFaixa[t].ids_iguais_a_api++;
        const pr = num(v.price);
        if (pr !== null && porFaixa[t].precos.length < 3) porFaixa[t].precos.push(pr);
      }
      testeIds.push({
        produto: l.p.external_id,
        id_c7drop_igual_id_api: d?.id === l.api.id,
        preco_api: l.api.preco ?? null,
        preco_promocional_api: l.api.preco_promocional ?? null,
        custo_velo: l.p.cost_price,
        opcoes_api: opcoesReais(l.api).length,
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
        exemplos_revisao: revisao.slice(0, 10).map((r) => ({ produto: r.p.external_id, titulo: r.p.title, motivo: r.motivo })),
      },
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
