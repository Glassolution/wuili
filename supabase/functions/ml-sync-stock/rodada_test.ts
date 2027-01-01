import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
Deno.test({ name: "rodada completa com banco e ML de mentira", sanitizeOps: false, sanitizeResources: false, fn: async () => {
  Deno.env.set("SUPABASE_URL", "http://db.local"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "k");
  let handler: (r: Request) => Promise<Response>;
  // deno-lint-ignore no-explicit-any -- troca do servidor só no teste
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mesmo motivo
  (Deno as any).serve = (h: any) => { handler = h; };
  const pub = (id: string, o = {}) => ({ id, user_id: "u1", ml_item_id: "MLB" + id, title: "t " + id, status: "active", catalog_product_id: "p1", paused_reason: null, stock_synced_at: null, estoque_motivo: null, estoque_motivo_em: null, price: 100, cost_price: 50, ...o });
  const pubs = [pub("ok"), pub("demais"), pub("sumiu"), pub("zerado", { catalog_product_id: "p0" }), pub("titulo", { catalog_product_id: null, cost_price: 1 }),
    pub("semprod", { catalog_product_id: null }), pub("velho", { catalog_product_id: "cj" }), pub("off", { user_id: "u2" }), pub("volta", { status: "paused", paused_reason: "velo_out_of_stock" }), pub("recusa")];
  const puts: string[] = [], patches: Array<[string, Record<string, unknown>]> = [];
  const j = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
  globalThis.fetch = (async (i: Request | URL | string, init?: RequestInit) => {
    const url = decodeURIComponent(i instanceof Request ? i.url : String(i)), m = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.includes("mercadolibre")) {
      if (m === "PUT") { puts.push(url.split("/items/")[1] + " " + JSON.stringify(body)); return url.includes("recusa") ? j({ message: "x" }, 400) : j({}); }
      const ids = url.match(/ids=([^&]+)/)![1].split(",");
      return j(ids.map((id) => id === "MLBsumiu" ? { code: 404, body: {} } : { code: 200, body: { id, status: "active", available_quantity: id === "MLBok" || id === "MLBtitulo" ? 18 : 99, variations: [] } }));
    }
    if (url.includes("rpc/usuarios_com_plano")) return j(["u1", "u2"]);
    if (url.includes("rpc/vendas_da_velo")) return j([{ chave: "titulo", motivo: "titulo", catalog_product_id: "uuid1" }]);
    if (url.includes("/user_publications")) { if (m === "PATCH") { patches.push([url.split("?")[1], body]); return j([]); } return j(pubs); }
    if (url.includes("/catalog_products")) return url.includes("select=id,external_id&") ? j([{ id: "uuid1", external_id: "p1" }])
      : j([{ external_id: "p1", stock_quantity: 20, is_active: true, title: "P", cost_price: 50, variants: null }, { external_id: "p0", stock_quantity: 0, is_active: true, title: "Z", cost_price: 50, variants: null }]);
    if (url.includes("/user_integrations")) return url.includes("select=user_id") ? j([{ user_id: "u1" }]) : j([{ access_token: "a", refresh_token: "b", expires_at: "2099-01-01", refresh_failed_at: null }]);
    return j([]);
  }) as typeof fetch;
  await import("./index.ts");
  const r = await (await handler!(new Request("http://x", { method: "POST", body: JSON.stringify({ trigger: "cron" }) }))).json();
  const de = (motivo: string) => patches.filter(([, b]) => b.estoque_motivo === motivo).map(([q]) => q.match(/in\.\((.*)\)/)![1]).join();
  assertEquals([de("ml_desconectado"), de("sem_produto"), de("fora_do_catalogo"), de("ml_sem_acesso"), de("ml_recusou")], ["off", "semprod", "velho", "sumiu", "recusa"]);
  assertEquals(puts.sort(), ['MLBdemais {"available_quantity":20}', 'MLBrecusa {"available_quantity":20}', 'MLBvolta {"status":"active","available_quantity":20}', 'MLBzerado {"status":"paused"}']);
  const conf = patches.find(([, b]) => b.estoque_motivo === null && b.stock_synced_at)![0].match(/in\.\((.*)\)/)![1].split(",").sort();
  assertEquals(conf, ["demais", "ok", "titulo", "volta", "zerado"]);
  assertEquals([r.summary.naoConferidos, r.summary.semConexaoIgnoradas, r.summary.semProdutoIgnoradas, r.summary.achadasPeloTitulo], [2, 1, 2, 1]);
} });
