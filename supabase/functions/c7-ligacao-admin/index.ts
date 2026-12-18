// c7-ligacao-admin
// ----------------
// Tela de admin "Ligação C7" (rodada C, 18/12/2026): liga à mão os produtos da
// Velo que GTIN e SKU não ligaram (c7_link_status = 'revisao') a um produto da
// API da C7. Só admin logado.
//
// Body:
//  • { acao: "listar" } → produtos ativos em revisão, cada um com até 4
//    candidatos (foto igual pelo nome do arquivo, nome parecido, preço perto),
//    e a lista dos produtos da API que nenhuma linha usa (para a busca da tela).
//  • { acao: "ligar", external_id, c7_product_id } → grava a ligação com o
//    método 'manual', liga as variações e já aplica o produto da API com as
//    mesmas regras da sync (estoque; preço só com usar_preco_vip ligado,
//    e aí custo >30% vai para revisão de preço; PAUSADO/ESGOTADO = estoque zero). Depois repassa ao ml-sync-stock.
//
// Na API da C7 só faz GET /produtos. Nunca compra nem gera PIX.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { C7SemChave, c7Fetch, listarProdutosC7 } from "../_shared/c7Api.ts";
import { type C7Produto, ligarVariacoes, type VarianteVelo } from "../_shared/c7Link.ts";
import { type ApiParaFoto, candidatosPara, imagensDaApi, indexarFotos } from "../_shared/c7Foto.ts";
import { afetouUmaLinha, calcularAtualizacao, estoqueDaApi, FILTRO_NAO_LIGADO } from "../_shared/c7Sync.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

type LinhaRevisao = {
  external_id: string;
  title: string | null;
  images: unknown;
  cost_price: number | null;
  stock_quantity: number | null;
  c7_sku: string | null;
  gtin: string | null;
};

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

/** Forma compacta do produto da API para a tela. */
function resumoApi(p: C7Produto) {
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
  };
}

async function listar(supa: Supa) {
  const [revisao, usados, lista] = await Promise.all([
    lerTudo<LinhaRevisao>((from, to) =>
      supa.from("catalog_products").select("external_id,title,images,cost_price,stock_quantity,c7_sku,gtin")
        .eq("source", "c7drop").eq("c7_link_status", "revisao").eq("is_active", true)
        .order("title").range(from, to)
    ),
    lerTudo<{ c7_product_id: string }>((from, to) =>
      supa.from("catalog_products").select("c7_product_id").not("c7_product_id", "is", null).range(from, to)
    ),
    listarProdutosC7(),
  ]);
  const idsUsados = new Set(usados.map((u) => u.c7_product_id));
  const livres = lista.produtos.filter((p) => !idsUsados.has(p.id));
  const apisFoto: ApiParaFoto[] = livres.map((p) => ({ id: p.id, nome: p.nome, imagens: imagensDaApi(p).urls, preco: num(p.preco) }));
  const idx = indexarFotos(apisFoto);
  const produtos = revisao.map((r) => {
    const images = listaDeUrls(r.images);
    const candidatos = candidatosPara({ external_id: r.external_id, title: r.title, images, cost_price: r.cost_price }, apisFoto, idx, 4);
    return {
      external_id: r.external_id,
      titulo: r.title,
      imagens: images.slice(0, 4),
      custo: num(r.cost_price),
      estoque: num(r.stock_quantity),
      sku: r.c7_sku,
      gtin: r.gtin,
      candidatos: candidatos.map((c) => ({ id: c.id, foto_bate: c.foto_bate, nome: c.nome, preco_proximo: c.preco_proximo })),
    };
  });
  // Os com foto igual primeiro: são os mais rápidos de conferir.
  produtos.sort((a, b) => Number(!!b.candidatos[0]?.foto_bate) - Number(!!a.candidatos[0]?.foto_bate));
  return {
    ok: true,
    api_completa: lista.completa,
    api_total: lista.total,
    resumo: {
      em_revisao: produtos.length,
      com_foto_igual: produtos.filter((p) => p.candidatos.some((c) => c.foto_bate)).length,
      api_sem_ligacao: livres.length,
    },
    produtos,
    api: livres.map(resumoApi),
  };
}

async function buscarProdutoApi(id: string): Promise<C7Produto | null> {
  const r = await c7Fetch<C7Produto>(`/produtos/${encodeURIComponent(id)}`);
  if (r.ok && r.dados && (r.dados as C7Produto).id === id) return r.dados as C7Produto;
  // Sem o endpoint de um produto só (ou outra forma de resposta): procura na listagem.
  const lista = await listarProdutosC7();
  return lista.produtos.find((p) => p.id === id) ?? null;
}

async function ligar(supa: Supa, adminId: string, externalId: string, apiId: string) {
  const { data: linha, error: lErr } = await supa.from("catalog_products")
    .select("external_id,title,cost_price,stock_quantity,is_active,variants,c7_link_status,c7_product_id,c7_preco_revisao,c7_ausente_desde")
    .eq("source", "c7drop").eq("external_id", externalId).maybeSingle();
  if (lErr) return json({ error: lErr.message }, 500);
  if (!linha) return json({ error: "Produto não encontrado no catálogo." }, 404);
  if (linha.c7_link_status === "ligado") return json({ error: "Este produto já está ligado." }, 409);

  const { data: outro } = await supa.from("catalog_products").select("external_id,title")
    .eq("c7_product_id", apiId).limit(1).maybeSingle();
  if (outro) return json({ error: `Esse produto da C7 já está ligado a "${outro.title ?? outro.external_id}".` }, 409);

  const api = await buscarProdutoApi(apiId);
  if (!api) return json({ error: "Produto não encontrado na API da C7." }, 404);

  const agora = new Date().toISOString();
  const vs = lerVariantes(linha.variants);
  const lig = ligarVariacoes(vs, api);
  const variants = vs.map((v, i) => (lig[i]?.c7_variation_id ? { ...v, c7_variation_id: lig[i].c7_variation_id } : v));
  const { data: gravou, error: gErr } = await supa.from("catalog_products").update({
    c7_product_id: apiId, c7_link_status: "ligado", c7_link_method: "manual", c7_linked_at: agora, variants,
  }).eq("source", "c7drop").eq("external_id", externalId).or(FILTRO_NAO_LIGADO).select("external_id");
  if (gErr) {
    const duplicado = /duplicate|unique/i.test(gErr.message);
    return json({ error: duplicado ? "Esse produto da C7 acabou de ser ligado a outro produto." : gErr.message }, duplicado ? 409 : 500);
  }
  if (!afetouUmaLinha(gravou)) return json({ error: "Nada foi gravado: o produto mudou de situação. Atualize a lista." }, 409);
  console.log(`[c7-ligacao-admin] ${externalId} → ${apiId} (manual, admin ${adminId})`);

  // Aplica já o produto da API, com as mesmas regras da sync.
  // Interruptor do custo VIP (0096): desligado (ou sem a coluna), a API não mexe em preço.
  const { data: chave, error: chaveErr } = await supa.from("c7_sync_state").select("usar_preco_vip").eq("id", 1).maybeSingle();
  const usarPrecoApi = !chaveErr && (chave as { usar_preco_vip?: boolean } | null)?.usar_preco_vip === true;
  const a = calcularAtualizacao({ ...linha, variants }, api, { travaPrecos: false, agora, usarPrecoApi });
  if (Object.keys(a.patch).length > 0) {
    await supa.from("catalog_products").update({ ...a.patch, c7_sincronizado_em: agora, updated_at: agora })
      .eq("source", "c7drop").eq("external_id", externalId);
  } else {
    await supa.from("catalog_products").update({ c7_sincronizado_em: agora }).eq("source", "c7drop").eq("external_id", externalId);
  }
  if (a.mudouParaMl) {
    const tarefa = fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-sync-stock`, {
      method: "POST",
      headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ externalIds: [externalId] }),
    }).then((r) => r.text()).catch((e) => console.error("[c7-ligacao-admin] ml-sync-stock:", e));
    const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    runtime?.waitUntil?.(tarefa);
  }
  return json({
    ok: true,
    variacoes_ligadas: lig.filter((x) => x?.c7_variation_id).length,
    custo_em_revisao: a.revisao ? { custo_atual: a.revisao.custo_atual, custo_api: a.revisao.custo_api } : null,
    estoque: estoqueDaApi(api),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const adminId = await adminLogado(req, supa);
  if (!adminId) return json({ error: "Acesso restrito" }, 403);
  const body = (await req.json().catch(() => ({}))) as { acao?: string; external_id?: string; c7_product_id?: string };
  try {
    if (body.acao === "listar") return json(await listar(supa));
    if (body.acao === "ligar") {
      if (!body.external_id || !body.c7_product_id) return json({ error: "Informe o produto da Velo e o da C7." }, 400);
      return await ligar(supa, adminId, body.external_id, body.c7_product_id);
    }
    return json({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-ligacao-admin] erro:", msg);
    return json({ error: msg }, 500);
  }
});
