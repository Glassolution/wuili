// assinatura-encerramento
// -----------------------
// Fim da assinatura (28/12/2026). Regras no banco (migration 0116) e em _shared/assinaturaFim.ts.
//
// Ações (POST { acao }):
//  • "rodar"  (cron a cada 10 min): atualiza a lista, avisa, pausa, desconecta e chama a volta.
//  • "usuario" { user_id } (service role): o mesmo só para uma pessoa (reembolso do plano aprovado).
//  • "simular_antigas" (admin): conta quem já estava sem plano. Não muda nada.
//  • "liberar_antigas" { confirmo: true } / "parar_antigas" (só admin logado): o ok do dono para
//    desconectar as contas antigas, em lotes de 50 por rodada. Não mexe nos anúncios delas.
//
// Nunca encerra anúncio. Nunca desconecta com pedido em aberto (desconectar_ml_sem_plano confere na hora).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { mlFetch } from "../_shared/mlClient.ts";
import { getSellerAccessToken } from "../_shared/mlSellerToken.ts";
import { vendedorTemPlano } from "../_shared/planoDoVendedor.ts";
import { estoqueDaVariante } from "../_shared/estoqueVariante.ts";
import { avisoPrecoRecusado, precoSugerido } from "../_shared/precoRecusado.ts";
import { getTransactionalSiteUrl, sendResendEmail } from "../_shared/transactional-email-templates.ts";
import {
  avisoDaSituacao, avisoEncerrada, emailDoAviso, pausarAnuncios, proximaTentativa, statusFinalNoMl,
  type Aviso, type ResultadoPausa, type Situacao,
} from "../_shared/assinaturaFim.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
type Supa = any;
const ORCAMENTO_MS = 100_000;
const LOTE_ANTIGAS = 50;
const agoraIso = () => new Date().toISOString();

async function quemChama(req: Request, supa: Supa): Promise<{ sistema: boolean; adminId: string | null }> {
  const nao = { sistema: false, adminId: null }, sim = { sistema: true, adminId: null };
  const segredo = (req.headers.get("x-cron-secret") ?? "").trim();
  if (segredo) {
    const { data } = await supa.from("cron_tokens").select("token").eq("name", "assinatura-encerramento").maybeSingle();
    if (data?.token && data.token === segredo) return sim;
  }
  try {
    if (Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null) return sim;
  } catch { /* sem segredo de cron configurado */ }
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return nao;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return sim;
  const { data } = await supa.auth.getUser(token);
  if (!data?.user?.id) return nao;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: data.user.id });
  return isAdmin === true ? { sistema: false, adminId: data.user.id } : nao;
}

async function ler<T>(consulta: PromiseLike<{ data: T | null; error: { message: string } | null }>, onde: string): Promise<T> {
  const { data, error } = await consulta;
  if (error) throw new Error(`${onde}: ${error.message}`);
  return data as T;
}

/** Aviso no app e por e-mail, uma vez por tipo + referência. E-mail que falha não segura o fluxo. */
async function avisar(supa: Supa, userId: string, a: Aviso) {
  const { error } = await supa.from("assinatura_avisos").insert({ user_id: userId, tipo: a.tipo, referencia: a.referencia });
  if (error) {
    if (error.code === "23505") return false; // já avisado
    throw new Error(`assinatura_avisos: ${error.message}`);
  }
  await supa.from("notifications").insert({ user_id: userId, type: "subscription", title: a.title, message: a.message, action_url: "/dashboard/planos" });
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const { data: perfil } = await supa.from("profiles").select("email").eq("user_id", userId).maybeSingle();
  if (!apiKey || !perfil?.email) return true;
  try {
    const envio = await sendResendEmail({ apiKey, to: perfil.email, subject: a.title, html: emailDoAviso(a, getTransactionalSiteUrl()) });
    await supa.from("assinatura_avisos").update({ email_tentativas: 1, ...(envio.sent ? { email_em: agoraIso() } : {}) })
      .eq("user_id", userId).eq("tipo", a.tipo).eq("referencia", a.referencia);
    if (!envio.sent) console.warn("[assinatura-encerramento] e-mail não saiu:", envio.status);
  } catch (e) {
    console.warn("[assinatura-encerramento] e-mail falhou:", (e as Error).message);
  }
  return true;
}

async function avisarSituacoes(supa: Supa, userId: string | null, prazo: number) {
  let enviados = 0;
  for (let de = 0; ; de += 1000) {
    const linhas = await ler<Situacao[]>(supa.rpc("assinatura_situacao", { p_user: userId })
      .in("situacao", ["ativo", "tolerancia"]).not("termina_em", "is", null).order("user_id").range(de, de + 999), "assinatura_situacao");
    for (const s of linhas) {
      const a = avisoDaSituacao(s);
      if (!a) continue;
      if (Date.now() > prazo) return enviados;
      if (await avisar(supa, s.user_id, a)) enviados++;
    }
    if (linhas.length < 1000) return enviados;
  }
}

const cabecalho = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

async function statusNoMl(token: string, ids: string[]) {
  const res = await mlFetch(`https://api.mercadolibre.com/items?ids=${ids.join(",")}&attributes=id,status`, { headers: cabecalho(token) });
  if (!res.ok) throw new Error(`ML items HTTP ${res.status}`);
  const lista = (await res.json()) as Array<{ code: number; body?: { id?: string; status?: string } }>;
  return new Map(lista.filter((x) => x.code === 200 && x.body?.id && x.body.status).map((x) => [x.body!.id!, x.body!.status!]));
}

async function mudarStatus(token: string, id: string, status: "paused" | "active") {
  const res = await mlFetch(`https://api.mercadolibre.com/items/${id}`, { method: "PUT", headers: cabecalho(token), body: JSON.stringify({ status }) });
  const texto = await res.text().catch(() => "");
  if (res.ok) return { ok: true, erro: "" };
  if (res.status >= 500 || res.status === 429 || res.status === 401) throw new Error(`ML HTTP ${res.status}`);
  return { ok: false, erro: texto.slice(0, 300) };
}

type Linha = { user_id: string; estado: string; terminou_em: string | null; anuncios_pausados: number; tentativas: number; created_at: string; updated_at: string };

async function pausar(supa: Supa, l: Linha, prazo: number): Promise<string> {
  const salvar = (campos: Record<string, unknown>) =>
    ler(supa.from("assinatura_encerramentos").update({ ...campos, updated_at: agoraIso() }).eq("user_id", l.user_id).eq("estado", "pausando"), "assinatura_encerramentos");
  const terminar = async (total: number, extra: Record<string, unknown>) => {
    await salvar({ estado: "pausada", pausada_em: agoraIso(), anuncios_pausados: total, tentativas: 0, proxima_em: agoraIso(), ...extra });
    if (total > 0) await avisar(supa, l.user_id, avisoEncerrada((l.terminou_em ?? l.created_at).slice(0, 10), total));
  };

  if (await vendedorTemPlano(supa, l.user_id)) return "tem_plano";
  const t = await getSellerAccessToken(supa, l.user_id);
  if (!t.ok) {
    const { data: integ } = await supa.from("user_integrations").select("refresh_token,refresh_failed_at")
      .eq("user_id", l.user_id).eq("platform", "mercadolivre").maybeSingle();
    if (!integ || integ.refresh_failed_at || !integ.refresh_token) {
      await terminar(l.anuncios_pausados, { sem_acesso_ml: true, ultimo_erro: "token do Mercado Livre vencido: não deu para pausar" });
      return "sem_acesso";
    }
    await salvar({ tentativas: l.tentativas + 1, proxima_em: proximaTentativa(l.tentativas), ultimo_erro: t.error });
    return "tentar_depois";
  }
  let r: ResultadoPausa;
  let jaPausados = 0;
  try {
    r = await pausarAnuncios({
      listar: () => ler(supa.from("user_publications").select("id,ml_item_id").eq("user_id", l.user_id)
        .in("status", ["active", "published"]).not("ml_item_id", "is", null).order("id").limit(1000), "user_publications"),
      temPlano: () => vendedorTemPlano(supa, l.user_id),
      statusNoMl: (ids) => statusNoMl(t.accessToken, ids),
      pausarNoMl: async (id) => {
        const p = await mudarStatus(t.accessToken, id, "paused");
        if (p.ok) jaPausados++;
        else {
          console.warn(`[assinatura-encerramento] pausa recusada ${id}: ${p.erro}`);
          const final = statusFinalNoMl(p.erro);
          if (final) await supa.from("user_publications").update({ status: final }).eq("ml_item_id", id).eq("user_id", l.user_id);
        }
        return p.ok;
      },
      gravar: async (id, campos) => { await ler(supa.from("user_publications").update(campos).eq("id", id), "user_publications"); },
      agora: () => Date.now(), prazo,
    });
  } catch (e) {
    await salvar({ anuncios_pausados: l.anuncios_pausados + jaPausados, tentativas: l.tentativas + 1, proxima_em: proximaTentativa(l.tentativas), ultimo_erro: (e as Error).message.slice(0, 300) });
    return "tentar_depois";
  }
  const total = l.anuncios_pausados + r.pausados;
  if (r.fim === "tem_plano") { await salvar({ anuncios_pausados: total }); return "tem_plano"; }
  // Depois de 12 tentativas (uns 2 dias), o que o ML não deixa pausar não segura mais a pessoa na fila.
  if (r.recusados && l.tentativas >= 12) {
    await terminar(total, { sem_acesso_ml: true, ultimo_erro: `${r.recusados} anúncio(s) que o ML não deixou pausar` });
    return "pausada";
  }
  if (r.fim === "falta") {
    await salvar({ anuncios_pausados: total, tentativas: r.recusados ? l.tentativas + 1 : l.tentativas,
      proxima_em: r.recusados ? proximaTentativa(l.tentativas) : agoraIso(), ultimo_erro: r.recusados ? `${r.recusados} anúncio(s) que o ML não deixou pausar` : null });
    return "falta";
  }
  await terminar(total, { ultimo_erro: null });
  return "pausada";
}

async function desconectar(supa: Supa, userId: string): Promise<string> {
  const r = await ler<string>(supa.rpc("desconectar_ml_sem_plano", { p_user: userId }), "desconectar_ml_sem_plano");
  // Anúncio que estava em revisão e voltou ao ar: pausa antes de desconectar.
  const campos = r === "anuncio_no_ar" ? { estado: "pausando", proxima_em: agoraIso() }
    : r === "pedido_em_aberto" || r === "esperando_24h" ? { proxima_em: new Date(Date.now() + 3 * 3600_000).toISOString() } : null;
  if (campos) await supa.from("assinatura_encerramentos").update({ ...campos, updated_at: agoraIso() }).eq("user_id", userId).in("estado", ["pausada", "antiga"]);
  return r;
}

/** Quem voltou e tem o ML ligado: o ml-sync-stock acerta preço e estoque e reativa os que têm estoque. */
async function chamarVolta(supa: Supa, userId: string | null) {
  const seisHoras = new Date(Date.now() - 6 * 3600_000).toISOString();
  let q = supa.from("assinatura_encerramentos").select("user_id").eq("estado", "voltou").or(`reativacao_em.is.null,reativacao_em.lt.${seisHoras}`)
    .order("reativacao_em", { ascending: true, nullsFirst: true }).limit(200);
  if (userId) q = q.eq("user_id", userId);
  const voltaram = (await ler<Array<{ user_id: string }>>(q, "voltaram")).map((v) => v.user_id);
  if (!voltaram.length) return 0;
  const pubs = await ler<Array<{ user_id: string }>>(supa.from("user_publications").select("user_id").in("user_id", voltaram).eq("status", "paused").eq("paused_reason", "assinatura_encerrada").limit(1000), "volta_pubs");
  const comPausa = [...new Set(pubs.map((p) => p.user_id))];
  const ligados = comPausa.length ? await ler<Array<{ user_id: string }>>(supa.from("user_integrations").select("user_id").in("user_id", comPausa).eq("platform", "mercadolivre"), "volta_ml") : [];
  let chamados = 0;
  for (const { user_id } of ligados.slice(0, 5)) {
    await supa.from("assinatura_encerramentos").update({ reativacao_em: agoraIso() }).eq("user_id", user_id);
    const chamada = fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-sync-stock`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
      body: JSON.stringify({ userId: user_id }),
    }).then((r) => r.text()).catch((e) => console.warn("[assinatura-encerramento] volta:", (e as Error).message));
    // deno-lint-ignore no-explicit-any -- EdgeRuntime não tem tipagem no Deno
    const rt = (globalThis as any).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(chamada); else await chamada;
    chamados++;
  }
  return chamados;
}

/**
 * Uma vez só: os anúncios marcados pela migration 0116 ('velo_preco_reativar'), pausados em 28/12
 * porque o ML recusou o preço. Com estoque, voltam ao ar com o aviso do preço sugerido.
 */
async function reativarPrecoRecusado(supa: Supa) {
  type P = { id: string; user_id: string; ml_item_id: string; title: string | null; price: number; cost_price: number; catalog_product_id: string; variation_value: string | null };
  const pubs = await ler<P[]>(supa.from("user_publications").select("id,user_id,ml_item_id,title,price,cost_price,catalog_product_id,variation_value")
    .eq("paused_reason", "velo_preco_reativar").eq("status", "paused").limit(50), "preco_reativar");
  const r = { reativados: 0, sem_estoque: 0, nao_deu: 0 };
  for (const p of pubs) {
    const { data: c } = await supa.from("catalog_products").select("stock_quantity,is_active,cost_price,variants,title").eq("external_id", p.catalog_product_id).maybeSingle();
    const estoque = (c && p.variation_value ? estoqueDaVariante(c.variants, p.variation_value) : null) ?? Number(c?.stock_quantity ?? 0);
    const motivo = async (paused_reason: string) => { await supa.from("user_publications").update({ paused_reason }).eq("id", p.id); };
    if (!c || c.is_active === false || estoque <= 0) { await motivo("velo_out_of_stock"); r.sem_estoque++; continue; }
    try {
      const t = await getSellerAccessToken(supa, p.user_id);
      if (!t.ok) { await motivo("velo_price_sync_failed"); r.nao_deu++; continue; }
      const m = await mudarStatus(t.accessToken, p.ml_item_id, "active");
      if (!m.ok) { await motivo("velo_price_sync_failed"); r.nao_deu++; console.warn(`[assinatura-encerramento] reativação recusada ${p.ml_item_id}: ${m.erro}`); continue; }
      const novo = Number(c.cost_price), antigo = Number(p.cost_price), preco = Number(p.price);
      const subiu = antigo > 0 && novo > antigo && preco > 0;
      const sugerido = subiu ? precoSugerido(preco, antigo, novo) : null;
      await supa.from("user_publications").update({ status: "active", paused_reason: null,
        ...(subiu ? { preco_recusado_em: agoraIso(), preco_recusado_custo: novo, preco_sugerido: sugerido } : {}) }).eq("id", p.id);
      if (subiu) await supa.from("notifications").insert(avisoPrecoRecusado({ userId: p.user_id, pubId: p.id, produto: c.title ?? p.title ?? p.ml_item_id, custoAntigo: antigo, custoNovo: novo, preco, sugerido: sugerido! }));
      r.reativados++;
    } catch (e) {
      console.warn("[assinatura-encerramento] reativação fica para a próxima rodada:", (e as Error).message);
    }
  }
  return r;
}

async function rodar(supa: Supa, userId: string | null) {
  const prazo = Date.now() + ORCAMENTO_MS;
  const config = await ler<{ ligado: boolean; antigas_liberadas_em: string | null }>(supa.from("assinatura_fim_config").select("ligado,antigas_liberadas_em").eq("id", 1).single(), "config");
  if (!config.ligado) return { desligado: true };
  const resumo: Record<string, unknown> = { lista: await ler(supa.rpc("assinatura_encerramentos_atualizar"), "atualizar") };
  const conta: Record<string, number> = {};
  const somar = (k: string) => { conta[k] = (conta[k] ?? 0) + 1; };

  if (!userId) resumo.preco = await reativarPrecoRecusado(supa);

  const fila = (estado: string, limite: number) => {
    let q = supa.from("assinatura_encerramentos").select("user_id,estado,terminou_em,anuncios_pausados,tentativas,created_at,updated_at").eq("estado", estado);
    q = userId ? q.eq("user_id", userId) : q.lte("proxima_em", agoraIso());
    return ler<Linha[]>(q.order("proxima_em").limit(limite), estado);
  };
  for (const l of await fila("pausando", 100)) {
    if (Date.now() > prazo) break;
    somar(`pausa_${await pausar(supa, l, prazo)}`);
  }
  resumo.avisos = await avisarSituacoes(supa, userId, prazo);
  for (const l of await fila("pausada", 100)) {
    if (Date.now() > prazo) break;
    somar(`desconexao_${await desconectar(supa, l.user_id)}`);
  }
  // Contas antigas: só depois do ok do dono, em lotes. Os anúncios delas não são tocados.
  if (!userId && config.antigas_liberadas_em) {
    for (const l of await fila("antiga", LOTE_ANTIGAS)) {
      if (Date.now() > prazo) break;
      somar(`antiga_${await desconectar(supa, l.user_id)}`);
    }
  }
  resumo.volta = await chamarVolta(supa, userId);
  return { ...resumo, ...conta };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const quem = await quemChama(req, supa);
    if (!quem.sistema && !quem.adminId) return json({ error: "Não autorizado" }, 401);
    const body = (await req.json().catch(() => ({}))) as { acao?: string; user_id?: string; confirmo?: boolean };

    if (body.acao === "simular_antigas") return json({ ok: true, ...(await ler<Record<string, unknown>>(supa.rpc("assinatura_simular_antigas"), "simular")) });
    if (body.acao === "liberar_antigas" || body.acao === "parar_antigas") {
      // O ok é do dono, logado no painel: nem o cron nem outra função libera.
      if (!quem.adminId) return json({ error: "Só um administrador logado pode liberar" }, 403);
      const liberar = body.acao === "liberar_antigas";
      if (liberar && body.confirmo !== true) return json({ error: "Falta a confirmação" }, 400);
      await ler(supa.from("assinatura_fim_config").update({ antigas_liberadas_em: liberar ? agoraIso() : null, antigas_liberadas_por: quem.adminId }).eq("id", 1), "config");
      return json({ ok: true, liberada: liberar });
    }
    if (body.acao === "rodar" || (body.acao === "usuario" && body.user_id)) {
      const r = await rodar(supa, body.acao === "usuario" ? body.user_id! : null);
      console.log("[assinatura-encerramento]", JSON.stringify(r));
      return json({ ok: true, ...r });
    }
    return json({ error: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error("[assinatura-encerramento] falhou:", (e as Error).message);
    return json({ error: "Não foi possível concluir agora" }, 500);
  }
});
