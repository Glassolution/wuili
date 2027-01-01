// ml-sync-stock
// -------------
// Sincroniza estoque e aumentos de custo do fornecedor (C7Drop, já atualizados
// pelo scrape-c7drop em catalog_products) com os anúncios no Mercado Livre.
//
// Regras:
//  • Produto sem estoque (stock_quantity = 0) ou inativo (is_active = false)
//    → PUT /items/{id} { status: 'paused' } e marcamos paused_reason =
//      'velo_out_of_stock' para saber que a pausa foi nossa.
//  • Produto voltou (stock > 0 e is_active) → reativamos SOMENTE o que nós
//    pausamos por estoque. Nunca reabrimos o que o vendedor pausou à mão.
//  • Anúncio no ar é lido no Mercado Livre (20 por chamada, _shared/mlAnunciosEmLote.ts). Quem
//    oferece mais do que a C7 tem é diminuído; nunca aumenta. Só com o interruptor
//    c7_sync_state.corrigir_quantidade_ml ligado (nasce desligado).
//  • Anúncio com variações: pausa sem estoque, mas não muda a quantidade nem reativa (ml_variacoes).
//  • stock_synced_at = conferido de verdade. Quem não pôde ser conferido guarda o motivo em
//    estoque_motivo (conta desconectada, sem produto, sem acesso, recusado...).
//  • Guarda de segurança: se mais de 20% dos produtos com anúncio no ar aparecerem zerados
//    na rodada (sinal de C7 fora do ar), abortamos sem pausar nada e avisamos os admins.
//  • Quando o custo C7 aumenta, o preço de venda sobe na mesma proporção para
//    preservar a margem configurada pelo lojista. Quedas de custo não reduzem
//    o preço. Se o ML recusar o reajuste, o anúncio NÃO é pausado: o lojista recebe
//    o custo novo e um preço sugerido (_shared/precoRecusado.ts).
//  • Só mexe em anúncio de vendedor com plano (_shared/planoDoVendedor.ts).
//  • Vendedor com plano mas com o Mercado Livre desconectado não entra no lote (a Velo não
//    consegue pausar por ele): recebe um aviso por semana se tiver anúncio sem estoque no ar.
//  • Pausa recusada pelo ML: confere o anúncio, tenta zerar a quantidade e, se nada servir,
//    grava o motivo em pausa_erro e avisa o vendedor (_shared/pausaRecusada.ts).
//  • Quem voltou a assinar: anúncio pausado por 'assinatura_encerrada' recebe preço e
//    estoque primeiro e só então volta ao ar.
//
// Modos:
//  • Cron / service role (sem body): percorre todos os usuários.
//  • Autenticado (JWT) ou { userId }: sincroniza apenas aquele usuário.
//  • { dryRun: true }: simulação. Lê os anúncios no ML de verdade e não grava nada no ML nem no
//    banco; por isso não renova acesso vencido (esses vendedores ficam fora e são contados).
//  • { externalIds: [...] }: só os anúncios desses produtos do catálogo
//    (chamado pela c7-sync-catalogo depois de cada rodada da API da C7).
//  • Anúncio-irmão de variação usa o custo daquela variação (gravado pela sync
//    da C7), não o custo do produto: evita vender a variação cara com o custo
//    da barata.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { ML_USER_AGENT, mlFetch } from "../_shared/mlClient.ts";
import { lerAnunciosEmLote, MAXIMO_POR_LOTE } from "../_shared/mlAnunciosEmLote.ts";
import { ordenarPorPrioridade, prioridadeDaPublicacao } from "./priority.ts";
import { isDeadRefreshError, markRefreshTokenDead } from "../_shared/mlSellerToken.ts";
import { custoDaVariante, estoqueDaVariante } from "../_shared/estoqueVariante.ts";
import { vendedoresComPlano } from "../_shared/planoDoVendedor.ts";
import { vendedoresConectados } from "../_shared/vendedoresConectados.ts";
import { decidirPausaRecusada } from "../_shared/pausaRecusada.ts";
import { avisoPrecoRecusado, mlRecusouOPreco, precoSugerido, recusaRecente } from "../_shared/precoRecusado.ts";
import { MOTIVO_ASSINATURA } from "../_shared/assinaturaFim.ts";
import { avisarAdminUmaVezPorDia } from "../_shared/avisoAdmin.ts";
import { corpoDeReativacao, leituraDoCorpo, quantidadeMenor, quedaEmMassa, ultimaPassagem, type Leitura, type MotivoSemConferencia } from "../_shared/estoqueConferencia.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PAUSED_BY_VELO = "velo_out_of_stock";
const PAUSED_PRICE_SYNC = "velo_price_sync_failed";
// Produto que saiu do catálogo (retirada dos C7 não ligados, c7_retirado_em): pausa com
// motivo próprio e NÃO reativa sozinho, mesmo que o produto volte a ter estoque.
const PAUSED_FORA_DO_CATALOGO = "velo_fora_do_catalogo";
const REQUEST_DELAY_MS = 120;
// Lote por execução: garante que cada rodada termine dentro do orçamento de
// tempo e que a próxima continue de onde parou (ordenação por stock_synced_at).
const DEFAULT_BATCH_LIMIT = 600;
// Conta a partir do início da chamada (antes contava só depois de carregar os
// ~13 mil anúncios, e a runtime podia encerrar antes de gravar o progresso).
const TIME_BUDGET_MS = 110_000;

// Status nossos que representam anúncio no ar / pausado por nós.
const SYNCABLE_STATUSES = ["active", "published", "paused"];

type Pub = {
  id: string;
  user_id: string;
  ml_item_id: string;
  status: string;
  catalog_product_id: string | null;
  paused_reason: string | null;
  stock_synced_at?: string | null;
  estoque_motivo?: string | null;
  estoque_motivo_em?: string | null;
  title?: string | null;
  /** Produto achado pelo título só para esta rodada: cuida do estoque, nunca do preço. */
  ligadoPeloTitulo?: boolean;
  // Anúncios-irmãos publicados por variação (modelo User Products do ML):
  // cada linha representa UM valor da dimensão (ex.: Cor = Azul).
  variation_value?: string | null;
  variation_group_id?: string | null;
  price: number | null;
  cost_price: number | null;
  preco_recusado_em?: string | null;
  preco_recusado_custo?: number | null;
};

type CatalogRow = {
  external_id: string;
  stock_quantity: number | null;
  is_active: boolean | null;
  title: string | null;
  variants?: unknown;
  cost_price: number | null;
  /** Retirado do catálogo de propósito (C7 não ligado): pausa sem volta automática. */
  c7_retirado_em?: string | null;
};

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
type Supa = any;

/** [410, 410, 0] → { "410": 2, "0": 1 } (0 = sem conexão). */
const contar = (codigos: number[]) => codigos.reduce<Record<string, number>>((a, c) => ({ ...a, [c]: (a[c] ?? 0) + 1 }), {});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getFreshToken(supabase: Supa, userId: string, semRenovar = false): Promise<string | null> {
  // Há usuários com mais de uma linha de integração ML (reconexões antigas):
  // `maybeSingle()` devolvia erro e derrubava a sincronização. Pegamos a mais recente.
  const { data: integRows } = await supabase
    .from("user_integrations")
    .select("access_token, refresh_token, expires_at, refresh_failed_at")
    .eq("user_id", userId)
    .eq("platform", "mercadolivre")
    .order("expires_at", { ascending: false, nullsFirst: false })
    .limit(1);
  const integ = Array.isArray(integRows) ? integRows[0] : null;
  if (!integ?.access_token) return null;

  const expiresAt = integ.expires_at ? new Date(integ.expires_at as string) : new Date(0);
  if (expiresAt > new Date(Date.now() + 60_000)) return integ.access_token as string;

  if (semRenovar) return null; // renovar troca o token e teria que gravar
  // Token morto (refresh impossível) ou sem refresh_token: não insiste.
  if (integ.refresh_failed_at || !integ.refresh_token) return null;

  const rr = await mlFetch("https://api.mercadolibre.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: Deno.env.get("ML_CLIENT_ID")!,
      client_secret: Deno.env.get("ML_CLIENT_SECRET")!,
      refresh_token: integ.refresh_token as string,
    }),
  });
  const rd = await rr.json().catch(() => ({}));
  if (!rr.ok || !rd.access_token) {
    console.warn(
      `[ml-sync-stock] refresh falhou user=${userId} status=${rr.status} body=${JSON.stringify(rd).slice(0, 300)}`,
    );
    if (isDeadRefreshError(rr.status, rd)) {
      await markRefreshTokenDead(userId, `sync-stock refresh ${rr.status}`);
    }
    return null;
  }

  await supabase
    .from("user_integrations")
    .update({
      access_token: rd.access_token,
      refresh_token: rd.refresh_token ?? integ.refresh_token,
      expires_at: new Date(Date.now() + (rd.expires_in ?? 21600) * 1000).toISOString(),
      refresh_failed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .eq("platform", "mercadolivre");

  return rd.access_token as string;
}

async function updateItem(
  token: string,
  itemId: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  const res = await mlFetch(`https://api.mercadolibre.com/items/${itemId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return { ok: true };
  const txt = await res.text().catch(() => "");
  return { ok: false, error: `HTTP ${res.status}: ${txt.substring(0, 300)}` };
}

async function lerPreco(token: string, itemId: string): Promise<number | null> {
  const res = await mlFetch(`https://api.mercadolibre.com/items/${itemId}?attributes=price`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json().catch(() => null)) as { price?: number } | null;
  return res.ok && Number(data?.price) > 0 ? Number(data!.price) : null;
}

/** Chamada ao ML que não deixa nada gravado: o mlFetch registra cada chamada no banco. Só para a simulação. */
async function buscarSemGravar(url: string, init: RequestInit = {}): Promise<Response> {
  await sleep(REQUEST_DELAY_MS);
  const headers = new Headers(init.headers);
  headers.set("User-Agent", ML_USER_AGENT);
  return fetch(url, { ...init, headers });
}

/** Grava por que os anúncios não puderam ser conferidos. */
async function marcarMotivo(supabase: Supa, ids: string[], motivo: MotivoSemConferencia) {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from("user_publications")
      .update({ estoque_motivo: motivo, estoque_motivo_em: new Date().toISOString() }).in("id", ids.slice(i, i + 200));
    if (error) console.warn(`[ml-sync-stock] motivo ${motivo}:`, error.message);
  }
}

/**
 * Anúncio sem ligação com o catálogo: descobre o produto pelo título, com a mesma regra que diz
 * se uma venda é da Velo. Só vale nesta rodada: a ligação não pode ser gravada porque o vendedor
 * já tem outro anúncio ligado ao mesmo produto (índice único), e por isso ficou vazia.
 */
async function acharPeloTitulo(supabase: Supa, pubs: Pub[]) {
  const achados = new Map<string, string>(); // id do anúncio → id do produto
  for (let i = 0; i < pubs.length; i += 100) {
    const { data, error } = await supabase.rpc("vendas_da_velo", {
      p_itens: pubs.slice(i, i + 100).map((p) => ({ chave: p.id, item_id: null, codigos: [], titulo: p.title ?? "" })),
    });
    if (error) { console.warn("[ml-sync-stock] procurar pelo título:", error.message); continue; }
    for (const r of (data ?? []) as Array<{ chave: string; catalog_product_id: string | null }>) {
      if (r.catalog_product_id) achados.set(r.chave, r.catalog_product_id);
    }
  }
  const produtos = [...new Set(achados.values())];
  const codigo = new Map<string, string>();
  for (let i = 0; i < produtos.length; i += 200) {
    const { data } = await supabase.from("catalog_products").select("id,external_id").in("id", produtos.slice(i, i + 200));
    for (const r of (data ?? []) as Array<{ id: string; external_id: string }>) codigo.set(r.id, r.external_id);
  }
  for (const p of pubs) {
    const ext = codigo.get(achados.get(p.id) ?? "");
    if (ext) { p.catalog_product_id = ext; p.ligadoPeloTitulo = true; }
  }
}

async function notify(supabase: Supa, userId: string, title: string, message: string) {
  try {
    await supabase.from("notifications").insert({
      user_id: userId,
      title,
      message,
      type: "warning",
    });
  } catch (e) {
    console.warn("[ml-sync-stock] notificação falhou:", (e as Error).message);
  }
}

/** Aviso que se repete no máximo uma vez por semana (por conta ou por anúncio). */
async function avisarNaSemana(supabase: Supa, userId: string, codigo: string, title: string, message: string, actionUrl: string, mlItemId?: string) {
  try {
    let q = supabase.from("notifications").select("id").eq("user_id", userId).eq("metadata->>code", codigo)
      .gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString()).limit(1);
    if (mlItemId) q = q.eq("metadata->>ml_item_id", mlItemId);
    const { data: ja } = await q;
    if (ja?.length) return;
    await supabase.from("notifications").insert({
      user_id: userId, title, message, type: "warning", action_url: actionUrl, metadata: { code: codigo, ...(mlItemId ? { ml_item_id: mlItemId } : {}) },
    });
  } catch (e) {
    console.warn("[ml-sync-stock] aviso semanal falhou:", (e as Error).message);
  }
}

/** Devolve true se o anúncio saiu do ar (zerado) ou "acertado" se já não estava ativo. */
async function tratarPausaRecusada(supabase: Supa, token: string, pub: Pub, produto: string, erro: string): Promise<"zerado" | "acertado" | "no_ar"> {
  const res = await mlFetch(`https://api.mercadolibre.com/items/${pub.ml_item_id}?attributes=id,status,variations`, { headers: { Authorization: `Bearer ${token}` } });
  const item = (await res.json().catch(() => null)) as { status?: string; variations?: Array<{ id: string | number }> } | null;
  const decisao = decidirPausaRecusada({ http: res.status, status: item?.status, variacoes: (item?.variations ?? []).map((v) => v.id) });
  if (decisao.tipo === "acertar_status") {
    // Já não está no ar por outro motivo: só acerta o status, sem dizer que a pausa foi da Velo.
    await supabase.from("user_publications").update({
      status: decisao.status, pausa_erro: null, pausa_erro_em: null, stock_synced_at: new Date().toISOString(),
    }).eq("id", pub.id);
    return "acertado";
  }
  let motivo = erro;
  if (decisao.tipo === "zerar") {
    const z = await updateItem(token, pub.ml_item_id, decisao.corpo);
    if (z.ok) return "zerado";
    motivo = `${erro} | zerar: ${z.error}`;
  } else motivo = `${erro} | leitura: HTTP ${res.status}`;
  await supabase.from("user_publications").update({ pausa_erro: motivo.slice(0, 600), pausa_erro_em: new Date().toISOString() }).eq("id", pub.id);
  await avisarNaSemana(supabase, pub.user_id, "PAUSA_RECUSADA", "Pause este anúncio no Mercado Livre",
    `"${produto}" está sem estoque na fornecedora e o Mercado Livre não deixou a Velo pausar. Pause direto no Mercado Livre para não vender o que não dá para enviar.`,
    "/dashboard/publicacoes", pub.ml_item_id);
  return "no_ar";
}

// O ML devolve "Cannot update item MLBxxx [status:closed, ...]" quando o anúncio
// já não existe mais como ativo. Não é erro nosso: sincronizamos o status local
// e paramos de tentar nas próximas rodadas.
const DEAD_ML_STATUS = ["closed", "inactive", "under_review", "payment_required"];
function deadStatusFrom(error?: string): string | null {
  const m = /\[status:([a-z_]+)/.exec(error ?? "");
  return m && DEAD_ML_STATUS.includes(m[1]) ? m[1] : null;
}
async function markLocalStatus(supabase: Supa, pubId: string, mlStatus: string) {
  await supabase
    .from("user_publications")
    .update({ status: mlStatus, stock_synced_at: new Date().toISOString() })
    .eq("id", pubId);
}

type Simulacao = {
  lidos: number; semResposta: number; falhasHttp: number[]; comVariacoes: number; foraDoArNoMl: number; pausariam: number; reativariam: number;
  exemplos: Array<{ anuncio: string; no_mercado_livre: number; na_c7: number }>;
};
const simulacaoVazia = (): Simulacao => ({ lidos: 0, semResposta: 0, falhasHttp: [], comVariacoes: 0, foraDoArNoMl: 0, pausariam: 0, reativariam: 0, exemplos: [] });

type UserResult = {
  checked: number;
  paused: number;
  reactivated: number;
  quantityFixed: number;
  pricesUpdated: number;
  /** Aumento recusado pelo ML nesta rodada (aviso ao vendedor, sem pausar). */
  priceRefused: number;
  errors: number;
  deadListings: number;
  naoConferidos?: number;
  /** Anúncios que oferecem mais do que a C7 tem (corrigidos só com o interruptor ligado). */
  ofereceMais: number;
  simulacao: Simulacao;
  timedOut?: boolean;
  error?: string;
  details: Array<Record<string, unknown>>;
};

async function syncUser(
  supabase: Supa,
  userId: string,
  pubs: Pub[],
  catalog: Map<string, CatalogRow>,
  dryRun: boolean,
  deadline: number,
  onlyPause = false,
  onlyPrices = false,
  corrigirQuantidade = false,
): Promise<UserResult> {
  const result: UserResult = {
    checked: 0,
    paused: 0,
    reactivated: 0,
    quantityFixed: 0,
    pricesUpdated: 0,
    priceRefused: 0,
    errors: 0,
    deadListings: 0,
    ofereceMais: 0,
    simulacao: simulacaoVazia(),
    details: [],
  };

  // Toda publicação percorrida (mesmo sem alteração) recebe stock_synced_at no
  // fim da rodada — é isso que faz o cursor avançar entre execuções do cron.
  const visitados: string[] = [];
  const falhas = new Map<MotivoSemConferencia, string[]>();
  const naoConferido = (pub: Pub, motivo: MotivoSemConferencia) => falhas.set(motivo, [...(falhas.get(motivo) ?? []), pub.id]);

  const comVariacoes: string[] = [];
  const sim = result.simulacao;

  const token = await getFreshToken(supabase, userId, dryRun);
  if (!token) {
    result.error = "sem_token_ml";
    if (!dryRun) await marcarMotivo(supabase, pubs.map((p) => p.id), "ml_sem_token");
    return result;
  }

  // Lê no ML o anúncio da vez junto com os próximos que também vão precisar.
  const precisaLer = (p: Pub) => p.status !== "paused" || [PAUSED_BY_VELO, PAUSED_PRICE_SYNC, MOTIVO_ASSINATURA].includes(p.paused_reason ?? "");
  const noMl = new Map<string, Leitura>();
  const lerDoMl = async (i: number): Promise<Leitura> => {
    const id = pubs[i].ml_item_id;
    if (!noMl.has(id)) {
      const ids = pubs.slice(i).filter((p) => precisaLer(p) && !noMl.has(p.ml_item_id)).slice(0, MAXIMO_POR_LOTE).map((p) => p.ml_item_id);
      const r = await lerAnunciosEmLote({ ids, token, campos: ["status", "available_quantity", "variations"], buscar: dryRun ? buscarSemGravar : mlFetch, origem: "ml-sync-stock" });
      sim.falhasHttp.push(...r.falhasHttp);
      for (const x of ids) noMl.set(x, leituraDoCorpo(r.anuncios.get(x)));
    }
    const l = noMl.get(id)!;
    if (l.ok) sim.lidos++; else sim.semResposta++;
    return l;
  };

  for (let i = 0; i < pubs.length; i++) {
    const pub = pubs[i];
    if (Date.now() > deadline) {
      result.timedOut = true;
      break;
    }
    const product = pub.catalog_product_id ? catalog.get(pub.catalog_product_id) : undefined;
    if (!product) continue; // já saiu do lote, com o motivo marcado
    visitados.push(pub.id);
    result.checked++;

    // Anúncio-irmão de variação: o estoque que vale é o daquele valor no
    // fornecedor, não o agregado do produto. Sem isso, um irmão continuaria
    // vendendo uma cor já zerada só porque as outras cores têm estoque.
    const stockDaVariante = pub.variation_value
      ? estoqueDaVariante(product.variants, pub.variation_value)
      : null;
    const stock = stockDaVariante ?? Number(product.stock_quantity ?? 0);
    const available = product.is_active !== false && stock > 0;
    const isPaused = pub.status === "paused";
    const pausedByVelo = pub.paused_reason === PAUSED_BY_VELO;
    const pausedByPrice = pub.paused_reason === PAUSED_PRICE_SYNC;
    const pausedByAssinatura = pub.paused_reason === MOTIVO_ASSINATURA;

    // ---- 0. Aumento de custo → preservar a mesma proporção custo/preço.
    // O custo local só avança depois que o ML confirma o novo preço. Assim,
    // uma falha permanece elegível para nova tentativa na próxima rodada.
    const oldCost = Number(pub.cost_price ?? 0);
    const custoVariante = pub.variation_value ? custoDaVariante(product.variants, pub.variation_value) : null;
    const newCost = Number(custoVariante ?? product.cost_price ?? 0);
    const oldPrice = Number(pub.price ?? 0);
    let precoEmDia = pub.ligadoPeloTitulo === true || !(oldCost > 0 && newCost > oldCost);
    if (!precoEmDia && oldPrice > 0 && !recusaRecente(pub, newCost)) {
      const newPrice = precoSugerido(oldPrice, oldCost, newCost);
      result.details.push({
        ml_item_id: pub.ml_item_id,
        action: "price_increase",
        old_cost: oldCost,
        new_cost: newCost,
        old_price: oldPrice,
        new_price: newPrice,
      });
      if (!dryRun) {
        // Já foi recusado antes: se a pessoa ajustou o preço no Mercado Livre, vale o dela.
        const precoNoMl = pub.preco_recusado_custo != null ? await lerPreco(token!, pub.ml_item_id) : null;
        const ajustadoPelaPessoa = precoNoMl !== null && Math.abs(precoNoMl - oldPrice) >= 0.01;
        if (!ajustadoPelaPessoa) {
          const priceResult = await updateItem(token!, pub.ml_item_id, { price: newPrice });
          await sleep(REQUEST_DELAY_MS);
          if (!priceResult.ok) {
            const dead = deadStatusFrom(priceResult.error);
            if (dead) {
              await markLocalStatus(supabase, pub.id, dead);
              result.deadListings++;
              continue;
            }
            console.warn(`[ml-sync-stock] preço falhou ${pub.ml_item_id}: ${priceResult.error}`);
            if (mlRecusouOPreco(priceResult.error)) {
              result.priceRefused++;
              await supabase.from("user_publications").update({
                preco_recusado_em: new Date().toISOString(), preco_recusado_custo: newCost, preco_sugerido: newPrice,
              }).eq("id", pub.id);
              // Um aviso por custo novo; as próximas tentativas são silenciosas.
              if (Number(pub.preco_recusado_custo ?? 0) !== newCost) {
                await supabase.from("notifications").insert(avisoPrecoRecusado({
                  userId, pubId: pub.id, produto: product.title ?? pub.ml_item_id,
                  custoAntigo: oldCost, custoNovo: newCost, preco: oldPrice, sugerido: newPrice, pausado: isPaused,
                }));
              }
            } else {
              result.errors++;
            }
          } else precoEmDia = true;
        } else precoEmDia = true;

        if (precoEmDia) {
          await supabase.from("user_publications").update({
            price: ajustadoPelaPessoa ? precoNoMl : newPrice,
            cost_price: newCost,
            stock_synced_at: new Date().toISOString(),
            preco_recusado_em: null, preco_recusado_custo: null, preco_sugerido: null,
          }).eq("id", pub.id);
          result.pricesUpdated++;
        }
      }
    }

    // Mutirão pontual de preços: não toca em estoque ou disponibilidade.
    if (onlyPrices) continue;

    // ---- 0b. Saiu do catálogo (retirada dos não ligados) e já estava pausado pela Velo:
    // troca o motivo para não reativar quando o estoque voltar.
    const foraDoCatalogo = product.is_active === false && !!product.c7_retirado_em;
    if (foraDoCatalogo && isPaused && (pausedByVelo || pausedByPrice || pausedByAssinatura)) {
      if (!dryRun) {
        await supabase.from("user_publications").update({ paused_reason: PAUSED_FORA_DO_CATALOGO, stock_synced_at: new Date().toISOString() }).eq("id", pub.id);
      }
      continue;
    }

    // ---- 1. Indisponível no fornecedor → pausar
    if (!available && !isPaused) {
      result.details.push({ ml_item_id: pub.ml_item_id, action: "pause", stock, is_active: product.is_active });
      sim.pausariam++;
      if (dryRun) continue;
      const r = await updateItem(token!, pub.ml_item_id, { status: "paused" });
      await sleep(REQUEST_DELAY_MS);
      if (!r.ok) {
        const dead = deadStatusFrom(r.error);
        if (dead) {
          await markLocalStatus(supabase, pub.id, dead);
          result.deadListings++;
          continue;
        }
        console.warn(`[ml-sync-stock] pausa falhou ${pub.ml_item_id}: ${r.error}`);
        const fim = await tratarPausaRecusada(supabase, token!, pub, product.title ?? pub.ml_item_id, r.error ?? "sem detalhe");
        await sleep(REQUEST_DELAY_MS);
        if (fim === "acertado") { result.deadListings++; continue; }
        if (fim === "no_ar") { result.errors++; naoConferido(pub, "ml_recusou"); continue; }
      }
      await supabase
        .from("user_publications")
        .update({
          status: "paused",
          paused_reason: foraDoCatalogo ? PAUSED_FORA_DO_CATALOGO : PAUSED_BY_VELO,
          pausa_erro: null, pausa_erro_em: null,
          stock_synced_at: new Date().toISOString(),
        })
        .eq("id", pub.id);
      result.paused++;
      await notify(
        supabase,
        userId,
        foraDoCatalogo ? "Produto saiu do catálogo" : "Anúncio pausado por falta de estoque",
        foraDoCatalogo
          ? `O produto "${product.title ?? pub.ml_item_id}" saiu do catálogo da Velo e não está mais disponível para venda. Por isso, o seu anúncio no Mercado Livre foi pausado. Você pode escolher outro produto no Catálogo para anunciar.`
          : `O produto "${product.title ?? pub.ml_item_id}" ficou indisponível no fornecedor e o anúncio foi pausado no Mercado Livre. Ele volta ao ar automaticamente quando o estoque retornar.`,
      );
      continue;
    }

    // Modo `onlyPause`: usado em ações pontuais (ex.: mutirão de anúncios com
    // estoque zerado). Não reativa nem reenvia quantidade.
    if (onlyPause) continue;

    // ---- 2. Voltou a ter estoque → reativar somente o que nós pausamos.
    // Pausa por preço recusado no ML também volta quando o custo do catálogo
    // deixou de estar acima do custo do anúncio (ex.: custo voltou ao antigo):
    // a margem que motivou a pausa já não está em risco.
    // Quem voltou a assinar segue a mesma regra: só volta ao ar com o preço em dia.
    if (available && isPaused && (pausedByVelo || ((pausedByPrice || pausedByAssinatura) && precoEmDia))) {
      const leitura = await lerDoMl(i);
      if (!leitura.ok) { result.errors++; naoConferido(pub, leitura.motivo); continue; }
      if (leitura.temVariacoes) { sim.comVariacoes++; comVariacoes.push(pub.id); continue; }
      result.details.push({ ml_item_id: pub.ml_item_id, action: "reactivate", stock });
      sim.reativariam++;
      if (dryRun) continue;
      const r = await updateItem(token!, pub.ml_item_id, corpoDeReativacao(leitura, stock));
      await sleep(REQUEST_DELAY_MS);
      if (!r.ok) {
        const dead = deadStatusFrom(r.error);
        if (dead) {
          await markLocalStatus(supabase, pub.id, dead);
          result.deadListings++;
          continue;
        }
        result.errors++;
        naoConferido(pub, "ml_recusou");
        console.warn(`[ml-sync-stock] reativação falhou ${pub.ml_item_id}: ${r.error}`);
        continue;
      }
      await supabase
        .from("user_publications")
        .update({
          status: "active",
          paused_reason: null,
          stock_synced_at: new Date().toISOString(),
        })
        .eq("id", pub.id);
      result.reactivated++;
      continue;
    }

    // ---- 3. Anúncio no ar: lê no ML e diminui a quantidade que passa do estoque da C7.
    if (available && !isPaused) {
      const leitura = await lerDoMl(i);
      if (!leitura.ok) { result.errors++; naoConferido(pub, leitura.motivo); continue; }
      // Fora do ar no ML: quem acerta o status e avisa o vendedor é a ml-sync-listings-status.
      if (leitura.status !== "active") { sim.foraDoArNoMl++; continue; }
      if (leitura.temVariacoes) { sim.comVariacoes++; comVariacoes.push(pub.id); continue; }
      const menor = quantidadeMenor(leitura, stock);
      if (menor === null) continue;
      result.ofereceMais++;
      result.details.push({ ml_item_id: pub.ml_item_id, action: "quantity", qty: menor, no_ml: leitura.quantidade, aplicado: corrigirQuantidade && !dryRun });
      if (sim.exemplos.length < 10) sim.exemplos.push({ anuncio: pub.ml_item_id, no_mercado_livre: leitura.quantidade, na_c7: Math.floor(stock) });
      if (dryRun || !corrigirQuantidade) continue;

      const r = await updateItem(token!, pub.ml_item_id, { available_quantity: menor });
      if (!r.ok) {
        const dead = deadStatusFrom(r.error);
        if (dead) {
          await markLocalStatus(supabase, pub.id, dead);
          result.deadListings++;
          continue;
        }
        console.warn(`[ml-sync-stock] quantidade falhou ${pub.ml_item_id}: ${r.error}`);
        result.errors++;
        naoConferido(pub, "ml_recusou");
        continue;
      }
      result.quantityFixed++;
    }
  }

  // Modos parciais (onlyPrices/onlyPause) não conferem o estoque: não mexem na marca.
  if (!dryRun && !onlyPrices && !onlyPause) {
    const agora = new Date().toISOString();
    const falharam = new Set([...falhas.values()].flat());
    const conferidos = visitados.filter((id) => !falharam.has(id));
    for (let i = 0; i < conferidos.length; i += 200) {
      const { error } = await supabase
        .from("user_publications")
        .update({ stock_synced_at: agora, estoque_motivo: null, estoque_motivo_em: null })
        .in("id", conferidos.slice(i, i + 200));
      if (error) console.warn("[ml-sync-stock] marca de conferido:", error.message);
    }
    await marcarMotivo(supabase, comVariacoes, "ml_variacoes");
    for (const [motivo, ids] of falhas) await marcarMotivo(supabase, ids, motivo);
    result.naoConferidos = falharam.size;
  }

  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const inicio = Date.now();
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const dryRun = body?.dryRun === true;
    const force = body?.force === true; // ignora a guarda dos 20%
    // `onlyPause`: só pausa anúncios cujo produto está sem estoque/inativo.
    const onlyPause = body?.onlyPause === true;
    const onlyPrices = body?.onlyPrices === true;
    const batchLimit = Number.isFinite(Number(body?.limit))
      ? Math.max(1, Math.min(5000, Number(body.limit)))
      : DEFAULT_BATCH_LIMIT;

    let targetUserId: string | null = null;
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (jwt && jwt !== Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) {
      const { data: userRes } = await supabase.auth.getUser(jwt);
      if (userRes?.user) targetUserId = userRes.user.id;
    }
    if (!targetUserId && typeof body?.userId === "string") targetUserId = body.userId as string;
    const externalIds = Array.isArray(body?.externalIds)
      ? Array.from(new Set((body.externalIds as unknown[]).filter((v): v is string => typeof v === "string" && v.length > 0)))
      : null;

    // ---- Publicações rastreáveis (paginado: o PostgREST corta em 1000 linhas)
    let pubs: Pub[] = [];
    const PAGE = 1000;
    // Automação só para quem tem plano. Se a consulta falhar, a rodada para aqui sem mexer em nada.
    // Lê só os anúncios deles: antes lia todos e parava em 20 mil linhas.
    const comPlano = await vendedoresComPlano(supabase);
    const donos = [...comPlano].filter((id) => !targetUserId || id === targetUserId);
    // Com externalIds, lê só os anúncios desses produtos (em fatias de 200 ids).
    const fatias: Array<string[] | null> = externalIds
      ? Array.from({ length: Math.ceil(externalIds.length / 200) }, (_, i) => externalIds.slice(i * 200, i * 200 + 200))
      : [null];
    for (const fatia of fatias) for (let d = 0; d < donos.length; d += 100) {
      for (let from = 0; ; from += PAGE) {
        let pubQuery = supabase
          .from("user_publications")
          .select("id,user_id,ml_item_id,title,status,catalog_product_id,paused_reason,stock_synced_at,estoque_motivo,estoque_motivo_em,variation_value,variation_group_id,price,cost_price,preco_recusado_em,preco_recusado_custo")
          .not("ml_item_id", "is", null)
          .in("user_id", donos.slice(d, d + 100))
          .in("status", SYNCABLE_STATUSES)
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (fatia) pubQuery = pubQuery.in("catalog_product_id", fatia);

        const { data: page, error: pubErr } = await pubQuery;
        if (pubErr) throw pubErr;
        const rows = (page ?? []) as Pub[];
        pubs.push(...rows);
        if (rows.length < PAGE) break;
      }
    }
    // Quem está há mais tempo sem passar pela rotina vem primeiro.
    pubs.sort((a, b) => ultimaPassagem(a) - ultimaPassagem(b) || a.id.localeCompare(b.id));
    const grava = !dryRun && !onlyPrices && !onlyPause;
    const semLigacao = pubs.filter((p) => !p.catalog_product_id);
    if (semLigacao.length > 0) await acharPeloTitulo(supabase, semLigacao);

    if (pubs.length === 0) {
      return new Response(
        JSON.stringify({ summary: { publications: 0 }, ranAt: new Date().toISOString() }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ---- Catálogo correspondente (external_id = catalog_product_id)
    const ids = Array.from(new Set(pubs.map((p) => p.catalog_product_id).filter((v): v is string => !!v)));
    const catalog = new Map<string, CatalogRow>();
    for (let i = 0; i < ids.length; i += 200) {
      const slice = ids.slice(i, i + 200);
      const { data, error } = await supabase
        .from("catalog_products")
        .select("external_id,stock_quantity,is_active,title,variants,cost_price,c7_retirado_em")
        .in("external_id", slice);
      if (error) throw error;
      for (const row of (data ?? []) as CatalogRow[]) catalog.set(row.external_id, row);
    }

    // ---- Desconectados: sem autorização a Velo não pausa nada. Ficavam para sempre na frente
    // da fila (nunca recebiam stock_synced_at) e tomavam o lugar de quem está conectado.
    const conectados = await vendedoresConectados(supabase, new Set(pubs.map((p) => p.user_id)));
    const semEstoqueSemConexao = new Map<string, number>();
    for (const p of pubs) {
      if (conectados.has(p.user_id) || p.status === "paused") continue;
      const prod = catalog.get(p.catalog_product_id ?? "");
      if (!prod) continue;
      const est = (p.variation_value ? estoqueDaVariante(prod.variants, p.variation_value) : null) ?? Number(prod.stock_quantity ?? 0);
      if (prod.is_active === false || est <= 0) semEstoqueSemConexao.set(p.user_id, (semEstoqueSemConexao.get(p.user_id) ?? 0) + 1);
    }
    const lidasComPlano = pubs.length;
    if (grava) await marcarMotivo(supabase, pubs.filter((p) => !conectados.has(p.user_id) && p.estoque_motivo !== "ml_desconectado").map((p) => p.id), "ml_desconectado");
    pubs = pubs.filter((p) => conectados.has(p.user_id));
    if (!dryRun && !onlyPrices) {
      for (const [uid, n] of semEstoqueSemConexao) {
        await avisarNaSemana(supabase, uid, "SEM_ESTOQUE_DESCONECTADO", "Reconecte o Mercado Livre para pausar anúncio sem estoque",
          `${n === 1 ? "1 anúncio seu está" : `${n} anúncios seus estão`} sem estoque na fornecedora e a Velo não consegue pausar porque a sua conta do Mercado Livre está desconectada. Reconecte em Integrações ou pause direto no Mercado Livre.`,
          "/dashboard/integracoes");
      }
    }

    // ---- Sem produto: não há estoque para comparar. Saem do lote (no fim da fila nunca
    // chegava a vez deles) e ficam com o motivo marcado.
    const semProduto = pubs.filter((p) => !catalog.has(p.catalog_product_id ?? ""));
    if (grava) {
      for (const motivo of ["sem_produto", "fora_do_catalogo"] as const) {
        const novos = semProduto.filter((p) => (p.catalog_product_id ? "fora_do_catalogo" : "sem_produto") === motivo && p.estoque_motivo !== motivo);
        await marcarMotivo(supabase, novos.map((p) => p.id), motivo);
      }
    }
    pubs = pubs.filter((p) => catalog.has(p.catalog_product_id ?? ""));

    // ---- Guarda de segurança: muito anúncio no ar com produto zerado de repente = provável
    // falha da C7. Produtos retirados do catálogo de propósito não contam. Com externalIds a
    // proporção seria só dos produtos que mudaram: vale para as rodadas completas.
    const noAr = new Set(pubs.filter((p) => p.status !== "paused").map((p) => p.catalog_product_id!));
    const tracked = Array.from(catalog.values()).filter((p) => noAr.has(p.external_id) && !p.c7_retirado_em);
    const outOfStock = tracked.filter((p) => p.is_active === false || Number(p.stock_quantity ?? 0) <= 0).length;
    if (!force && !dryRun && !externalIds && quedaEmMassa(tracked.length, outOfStock)) {
      console.error(`[ml-sync-stock] ABORTADO: ${outOfStock}/${tracked.length} produtos com anúncio no ar aparecem sem estoque — possível falha da C7.`);
      await avisarAdminUmaVezPorDia(supabase, "ml_estoque_parado", "Conferência de estoque parou",
        `${outOfStock} de ${tracked.length} produtos com anúncio no ar apareceram sem estoque de uma vez. A Velo não pausou nada, porque parece falha da C7. Confira o estoque na C7.`);
      return new Response(
        JSON.stringify({ aborted: true, reason: "out_of_stock_ratio_guard", outOfStock, tracked: tracked.length, ranAt: new Date().toISOString() }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ---- Agrupa por usuário
    const targets = onlyPause
      ? pubs.filter((p) => {
        const prod = p.catalog_product_id ? catalog.get(p.catalog_product_id) : undefined;
        if (!prod) return false;
        // Só estoque zerado: produtos apenas ocultados no Velo (is_active=false,
        // ex.: celulares) não devem derrubar anúncios que ainda têm estoque.
        return Number(prod.stock_quantity ?? 0) <= 0 && p.status !== "paused";
      })
      : pubs;
    // Lote da execução: as publicações já vêm ordenadas pela última passagem, então cada rodada pega quem está há mais tempo sem sync.
    const fila = ordenarPorPrioridade(targets, (p) => {
      const prod = p.catalog_product_id ? catalog.get(p.catalog_product_id) : undefined;
      const est = prod && p.variation_value ? estoqueDaVariante(prod.variants, p.variation_value) : null;
      const custo = prod && p.variation_value ? custoDaVariante(prod.variants, p.variation_value) : null;
      return prioridadeDaPublicacao(p, prod && custo !== null ? { ...prod, cost_price: custo } : prod, est ?? Number(prod?.stock_quantity ?? 0));
    });
    const lote = targetUserId ? fila : fila.slice(0, batchLimit);
    const restantes = Math.max(0, targets.length - lote.length);
    const byUser = new Map<string, Pub[]>();
    for (const p of lote) {
      const list = byUser.get(p.user_id) ?? [];
      list.push(p);
      byUser.set(p.user_id, list);
    }

    // Interruptor do dono. Sem resposta do banco = desligado.
    const { data: chave, error: chaveErr } = await supabase.from("c7_sync_state").select("corrigir_quantidade_ml").eq("id", 1).maybeSingle();
    if (chaveErr) console.warn("[ml-sync-stock] interruptor da quantidade:", chaveErr.message);
    const corrigirQuantidade = chave?.corrigir_quantidade_ml === true;
    const simulacao = simulacaoVazia();
    let ofereceMais = 0, vendedoresSemAcesso = 0, anunciosSemAcesso = 0;

    const perUser: Record<string, unknown> = {};
    let checked = 0, paused = 0, reactivated = 0, quantityFixed = 0, pricesUpdated = 0, priceRefused = 0, errors = 0, deadListings = 0, naoConferidos = 0;
    const deadline = inicio + TIME_BUDGET_MS;
    let timedOut = false;

    for (const [userId, list] of byUser) {
      if (Date.now() > deadline) { timedOut = true; break; }
      const r = await syncUser(supabase, userId, list, catalog, dryRun, deadline, onlyPause, onlyPrices, corrigirQuantidade);
      if (r.timedOut) timedOut = true;
      const { simulacao: s, ...resto } = r;
      perUser[userId] = resto;
      ofereceMais += r.ofereceMais;
      if (r.error) { vendedoresSemAcesso++; anunciosSemAcesso += list.length; }
      for (const k of ["lidos", "semResposta", "comVariacoes", "foraDoArNoMl", "pausariam", "reativariam"] as const) simulacao[k] += s[k];
      simulacao.falhasHttp.push(...s.falhasHttp);
      // No máximo 2 exemplos por vendedor, para mostrar casos variados.
      simulacao.exemplos.push(...s.exemplos.slice(0, Math.max(0, Math.min(2, 10 - simulacao.exemplos.length))));
      checked += r.checked;
      paused += r.paused;
      reactivated += r.reactivated;
      quantityFixed += r.quantityFixed;
      pricesUpdated += r.pricesUpdated;
      priceRefused += r.priceRefused;
      errors += r.errors;
      deadListings += r.deadListings;
      naoConferidos += r.naoConferidos ?? 0;
    }

    // Simulação: só números e exemplos, sem dados de vendedor.
    if (dryRun) {
      return new Response(JSON.stringify({
        simulacao: {
          anuncios_no_lote: lote.length, passaram_pela_simulacao: checked, lidos: simulacao.lidos, sem_resposta: simulacao.semResposta, falhas_http: contar(simulacao.falhasHttp),
          diminuiriam: ofereceMais, com_variacoes: simulacao.comVariacoes, fora_do_ar_no_mercado_livre: simulacao.foraDoArNoMl,
          pausariam: simulacao.pausariam, reativariam: simulacao.reativariam,
          vendedores_sem_acesso_valido_agora: vendedoresSemAcesso, anuncios_sem_acesso_valido_agora: anunciosSemAcesso,
          exemplos: simulacao.exemplos,
        },
        alcance: targetUserId ? "um vendedor" : "todos os vendedores com plano",
        correcao_de_quantidade_ligada: corrigirQuantidade, acabou_o_tempo: timedOut, ficaram_de_fora_do_lote: restantes, ranAt: new Date().toISOString(),
      }, null, 2), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    return new Response(
      JSON.stringify(
        {
          summary: {
            corrigirQuantidade,
            ofereceMais,
            lidosNoMl: simulacao.lidos,
            semRespostaDoMl: simulacao.semResposta,
            falhasHttp: contar(simulacao.falhasHttp),
            comVariacoes: simulacao.comVariacoes,
            dryRun,
            users: byUser.size,
            publications: pubs.length,
            trackedProducts: tracked.length,
            outOfStockProducts: outOfStock,
            checked,
            paused,
            reactivated,
            quantityFixed,
            pricesUpdated,
            priceRefused,
            semConexaoIgnoradas: lidasComPlano - pubs.length - semProduto.length,
            semProdutoIgnoradas: semProduto.length,
            achadasPeloTitulo: semLigacao.filter((p) => p.ligadoPeloTitulo).length,
            naoConferidos,
            semEstoqueSemConexao: [...semEstoqueSemConexao.values()].reduce((a, b) => a + b, 0),
            errors,
            deadListings,
            timedOut,
            batchLimit,
            externalIds: externalIds?.length ?? null,
            pendentesProximaRodada: restantes,
          },
          perUser,
          ranAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("[ml-sync-stock] fatal:", (e as Error).message);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
