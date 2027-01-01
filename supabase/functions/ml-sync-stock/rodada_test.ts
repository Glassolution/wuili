import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

// Roda as funções inteiras com banco e Mercado Livre de mentira.
type Chamada = [string, Record<string, unknown>];
const puts: string[] = [], patches: Chamada[] = [], gravacoes: string[] = [], avisos: Array<Record<string, unknown>> = [];
let ligado = false, modo: "filtro" | "antigo" | "410" = "filtro", vencido = false;
const pub = (id: string, o = {}) => ({ id, user_id: "u1", ml_item_id: "MLB" + id, title: "t " + id, status: "active", catalog_product_id: "p1", paused_reason: null, stock_synced_at: null, estoque_motivo: null, estoque_motivo_em: null, price: 100, cost_price: 50, ...o });
const pausado = { status: "paused", paused_reason: "velo_out_of_stock" };
const pubs = [pub("ok"), pub("demais"), pub("pouco"), pub("sumiu"), pub("zerado", { catalog_product_id: "p0" }), pub("titulo", { catalog_product_id: null, cost_price: 1 }),
  pub("semprod", { catalog_product_id: null }), pub("velho", { catalog_product_id: "cj" }), pub("off", { user_id: "u2" }), pub("volta", pausado), pub("varvolta", pausado), pub("var"), pub("recusa")];
const qtd: Record<string, number> = { MLBok: 18, MLBtitulo: 18, MLBpouco: 1, MLBvolta: 3 };
const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

let handler: (r: Request) => Promise<Response>;
// deno-lint-ignore no-explicit-any -- troca do servidor só no teste
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo motivo
(Deno as any).serve = (h: any) => { handler = h; };
Deno.env.set("SUPABASE_URL", "http://db.local"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "k");
globalThis.fetch = (async (i: Request | URL | string, init?: RequestInit) => {
  const url = decodeURIComponent(i instanceof Request ? i.url : String(i)), m = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.includes("mercadolibre")) {
    if (m === "PUT") { puts.push(url.split("/items/")[1] + " " + JSON.stringify(body)); return url.includes("recusa") ? j({ message: "x" }, 400) : j({}); }
    if (!url.includes("/items/bulk?ids=") || modo === "410") return new Response("Gone", { status: 410 });
    const ids = url.match(/ids=([^&]+)/)![1].split(",");
    return j(ids.map((id) => {
      if (id === "MLBsumiu") return modo === "filtro" ? {} : { code: 404, body: {} };
      const corpo = { id, status: "active", available_quantity: qtd[id] ?? 99, variations: id.includes("var") ? [{ id: 1 }, { id: 2 }] : [], shipping: { mode: "me2" } };
      return modo === "filtro" ? { body: corpo } : { code: 200, body: corpo };
    }).reverse());
  }
  if (m !== "GET" && !url.includes("/rpc/")) gravacoes.push(`${m} ${url}`);
  if (url.includes("rpc/usuarios_com_plano")) return j(["u1", "u2"]);
  if (url.includes("rpc/vendas_da_velo")) return j([{ chave: "titulo", motivo: "titulo", catalog_product_id: "uuid1" }]);
  if (url.includes("/c7_sync_state")) return j({ corrigir_quantidade_ml: ligado });
  if (url.includes("/notifications") && m === "POST") { avisos.push(body); return j([]); }
  if (url.includes("/user_publications")) {
    if (m === "PATCH") { patches.push([url.split("?")[1], body]); return j([]); }
    if (url.includes("sem_mercado_envios_em=not")) return j([]);
    return j(url.includes("neq.archived") ? pubs.map((p) => ({ ...p, status: "paused" })) : pubs);
  }
  if (url.includes("/catalog_products")) return url.includes("select=id,external_id&") ? j([{ id: "uuid1", external_id: "p1" }])
    : j([{ external_id: "p1", stock_quantity: 20, is_active: true, title: "P", cost_price: 50, variants: null }, { external_id: "p0", stock_quantity: 0, is_active: true, title: "Z", cost_price: 50, variants: null }]);
  if (url.includes("/user_integrations")) {
    const linha = { access_token: "a", refresh_token: "b", expires_at: vencido ? "2020-01-01" : "2099-01-01", refresh_failed_at: null };
    return url.includes("select=user_id") ? j([{ user_id: "u1" }]) : url.includes("limit=1") && url.includes("refresh_failed_at&") && String(new Headers(init?.headers).get("accept")).includes("object") ? j(linha) : j([linha]);
  }
  return j([]);
}) as typeof fetch;
await import("./index.ts");
const estoque = handler!;
await import("../ml-sync-listings-status/index.ts");
const status = handler!;

const rodar = async (h: typeof estoque, corpo: unknown) => {
  puts.length = patches.length = gravacoes.length = avisos.length = 0;
  return await (await h(new Request("http://x", { method: "POST", body: JSON.stringify(corpo) }))).json();
};
const lista = (q: string) => q.match(/in\.\((.*)\)/)?.[1].split(",").sort().join() ?? "";
const motivo = (m: string) => patches.filter(([, b]) => b.estoque_motivo === m).map(([q]) => lista(q)).join();
const teste = (name: string, fn: () => Promise<void>) => Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn });
const SEMPRE = ['MLBvolta {"status":"active"}', 'MLBzerado {"status":"paused"}'];

teste("interruptor desligado: lê, pausa e reativa, mas não muda quantidade", async () => {
  const r = await rodar(estoque, {});
  assertEquals(puts.sort(), SEMPRE);
  assertEquals([motivo("ml_desconectado"), motivo("sem_produto"), motivo("fora_do_catalogo"), motivo("ml_sem_resposta"), motivo("ml_variacoes")], ["off", "semprod", "velho", "sumiu", "var,varvolta"]);
  assertEquals([r.summary.ofereceMais, r.summary.quantityFixed, r.summary.comVariacoes, r.summary.corrigirQuantidade], [2, 0, 2, false]);
});
teste("interruptor ligado: só diminui; formato antigo também é lido", async () => {
  ligado = true; modo = "antigo";
  await rodar(estoque, {});
  ligado = false; modo = "filtro";
  assertEquals(puts.sort(), ['MLBdemais {"available_quantity":20}', 'MLBrecusa {"available_quantity":20}', ...SEMPRE]);
  assertEquals(motivo("ml_recusou"), "recusa");
});
teste("simulação lê o ML e não grava nada", async () => {
  ligado = true;
  const r = await rodar(estoque, { dryRun: true, limit: 5000 });
  ligado = false;
  assertEquals([puts, gravacoes], [[], []]);
  const { exemplos, ...n } = r.simulacao;
  assertEquals(n, { anuncios_no_lote: 10, passaram_pela_simulacao: 10, lidos: 8, sem_resposta: 1, falhas_http: {}, diminuiriam: 2, com_variacoes: 2, fora_do_ar_no_mercado_livre: 0, pausariam: 1, reativariam: 1, vendedores_sem_acesso_valido_agora: 0, anuncios_sem_acesso_valido_agora: 0 });
  assertEquals(exemplos[0], { anuncio: "MLBdemais", no_mercado_livre: 99, na_c7: 20 });
  assertEquals(JSON.stringify(r).includes("u1"), false);
});
teste("simulação não renova acesso vencido", async () => {
  vencido = true;
  const r = await rodar(estoque, { dryRun: true });
  vencido = false;
  assertEquals([gravacoes, r.simulacao.lidos, r.simulacao.anuncios_sem_acesso_valido_agora], [[], 0, 10]);
});
teste("410: pausa continua, ninguém é dado como conferido, encerrado ou reativado", async () => {
  modo = "410";
  const r = await rodar(estoque, {});
  modo = "filtro";
  assertEquals(puts, ['MLBzerado {"status":"paused"}']);
  assertEquals(motivo("ml_sem_resposta"), "demais,ok,pouco,recusa,sumiu,titulo,var,varvolta,volta");
  assertEquals(Object.keys(r.summary.falhasHttp), ["410"]);
});
teste("status: muitas mudanças viram um aviso por vendedor; item sem resposta não muda", async () => {
  const r = await rodar(status, {});
  assertEquals([r.summary.updated, r.summary.semResposta], [12, 1]);
  assertEquals(avisos.length, 2); // u1 e u2
  assertEquals(avisos[0].message, "Dos seus anúncios, 11 voltaram a ficar ativos. Veja em Publicações.");
  assertEquals(patches.some(([q]) => q.includes("eq.sumiu")), false);
});
teste("status com 410: nada muda e ninguém é avisado", async () => {
  modo = "410";
  const r = await rodar(status, {});
  modo = "filtro";
  assertEquals([patches.length, avisos.length, r.summary.falhasHttp], [0, 0, [410]]);
});
