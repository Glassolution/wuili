import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { exigirPlano, readPanelPlan, type PanelClient } from "../_shared/exigirPlano.ts";
import { checarQuotaAtlas } from "../_shared/atlas-quota.ts";

const uid = "00000000-0000-4000-8000-000000000001";
type Fixture = { permission?: boolean; rpcError?: boolean; subscriptions?: unknown[]; roles?: string[]; failTable?: string };
function client(f: Fixture = {}): PanelClient {
  return {
    rpc(_name, args) {
      assertEquals(args.p_user, uid);
      return Promise.resolve({ data: f.permission ?? false, error: f.rpcError ? { message: "failure" } : null });
    },
    from(table) {
      const result = { data: table === "subscriptions" ? f.subscriptions ?? [] : table === "user_roles" ? (f.roles ?? []).map(role => ({ role })) : [],
        count: 0, error: table === f.failTable ? { message: "failure" } : null };
      // A fluent fixture, not a production database client.
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "neq", "gte"]) query[method] = (...args: unknown[]) => {
        if (method === "eq" && args[0] === "user_id") assertEquals(args[1], uid);
        return query;
      };
      query.then = (resolve: (r: typeof result) => unknown) => Promise.resolve(result).then(resolve);
      return query;
    },
  };
}
const active = { id: "s1", plan: "pro", status: "active", provider: "validapay", current_period_end: new Date(Date.now() + 86400000).toISOString() };

Deno.test("sem plano recebe exatamente 402 PLANO_NECESSARIO", async () => {
  const response = (await exigirPlano(client(), uid))!;
  assertEquals(response.status, 402);
  assertEquals(await response.json(), { error: "Escolha um plano para usar a Velo.", code: "PLANO_NECESSARIO" });
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
});
Deno.test("assinatura ativa libera e preserva a cota Pro", async () => {
  const db = client({ subscriptions: [active] });
  assertEquals(await exigirPlano(db, uid), null);
  assertEquals(await readPanelPlan(db, uid), "pro");
});
Deno.test("três dias de tolerância de período pago liberam", async () => {
  const db = client({ subscriptions: [{ ...active, current_period_end: new Date(Date.now() - 2 * 86400000).toISOString() }] });
  assertEquals(await exigirPlano(db, uid), null);
  assertEquals(await readPanelPlan(db, uid), "pro");
});
Deno.test("past_due reconhecido pelo banco mantém acesso e mensagens Pro", async () => {
  const db = client({ permission: true, subscriptions: [{ ...active, status: "past_due", past_due_em: new Date().toISOString(), current_period_end: new Date(Date.now() - 86400000).toISOString() }] });
  assertEquals(await exigirPlano(db, uid), null);
  assertEquals(await readPanelPlan(db, uid), "pro");
  assertEquals((await checarQuotaAtlas(db, uid)).permitido, true);
});
Deno.test("cancelada com período já pago continua usando a cota", async () => {
  const db = client({ permission: true, subscriptions: [{ ...active, status: "cancelled" }] });
  assertEquals(await exigirPlano(db, uid), null);
  assertEquals(await readPanelPlan(db, uid), "pro");
});
for (const role of ["admin", "moderator", "influencer"]) {
  Deno.test(`${role} libera sem assinatura e não recebe cota zero`, async () => {
    const db = client({ roles: [role] });
    assertEquals(await exigirPlano(db, uid), null);
    assertEquals(await readPanelPlan(db, uid), "business");
    assertEquals((await checarQuotaAtlas(db, uid)).permitido, true);
  });
}
Deno.test("mais de três dias sem permissão do banco bloqueia", async () => {
  const db = client({ subscriptions: [{ ...active, current_period_end: new Date(Date.now() - 4 * 86400000).toISOString() }] });
  assertEquals((await exigirPlano(db, uid))?.status, 402);
});
for (const failTable of ["subscriptions", "user_roles"]) {
  Deno.test(`falha em ${failTable} retorna 503, nunca sem plano`, async () => {
    assertEquals((await exigirPlano(client({ failTable }), uid))?.status, 503);
  });
}
Deno.test("falha na RPC retorna 503", async () => {
  assertEquals((await exigirPlano(client({ rpcError: true }), uid))?.status, 503);
});
Deno.test("zero mensagens nunca significa ilimitado, inclusive com falha de leitura", async () => {
  assertEquals((await checarQuotaAtlas(client(), uid)).permitido, false);
  assertEquals((await checarQuotaAtlas(null, uid)).permitido, false);
});