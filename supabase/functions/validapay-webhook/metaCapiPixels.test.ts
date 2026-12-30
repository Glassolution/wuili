import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  META_PIXEL_BM1,
  META_PIXEL_BM2,
  purchaseEventId,
  trackMetaPurchase,
  trackMetaPurchaseTodosPixels,
} from "../_shared/metaCapi.ts";

type Linha = { event_id: string; status: string };

// Admin falso com a mesma forma do usado em firstPurchase.test.ts.
function adminFalso(store: Linha[]) {
  return {
    from: () => ({
      select: () => ({ eq: (_k: string, v: string) => ({ maybeSingle: async () => ({ data: store.find((r) => r.event_id === v) ?? null }) }) }),
      insert: async (r: { event_id: string }) =>
        store.some((x) => x.event_id === r.event_id) ? { error: { code: "23505" } } : (store.push({ event_id: r.event_id, status: "disabled" }), { error: null }),
      update: (u: { status?: string }) => ({
        eq: async (_k: string, v: string) => {
          const r = store.find((x) => x.event_id === v);
          if (r && u.status) r.status = u.status;
          return {};
        },
      }),
    }),
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "a@b.c" } } }) } },
  };
}

type Envio = { pixel: string; token: string; eventId: string };

async function comFetchFalso(fn: (envios: Envio[]) => Promise<void>) {
  const envios: Envio[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    const body = JSON.parse(String(init?.body ?? "{}"));
    envios.push({ pixel: u.pathname.split("/")[2], token: u.searchParams.get("access_token") ?? "", eventId: body.data?.[0]?.event_id });
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  try {
    await fn(envios);
  } finally {
    globalThis.fetch = orig;
  }
}

const compra = { subscriptionId: "s1", userId: "u1", value: 49.9, plan: "base" };

Deno.test("Meta BM 2: com o token, o Purchase vai aos dois pixels com o mesmo event_id", async () => {
  Deno.env.set("META_CAPI_ENABLED", "true");
  Deno.env.set("META_CAPI_ACCESS_TOKEN", "token-bm1");
  Deno.env.set("META_CAPI_ACCESS_TOKEN_BM2", "token-bm2");
  const store: Linha[] = [];
  await comFetchFalso(async (envios) => {
    // deno-lint-ignore no-explicit-any
    await trackMetaPurchaseTodosPixels(adminFalso(store) as any, compra);
    assertEquals(envios, [
      { pixel: META_PIXEL_BM1.id, token: "token-bm1", eventId: purchaseEventId("s1") },
      { pixel: META_PIXEL_BM2.id, token: "token-bm2", eventId: purchaseEventId("s1") },
    ]);
    // Na tabela, uma linha por pixel; a do BM 2 com sufixo.
    assertEquals(store.map((r) => [r.event_id, r.status]), [["purchase_s1", "sent"], ["purchase_s1:bm2", "sent"]]);
    // Webhook repetido não reenvia a nenhum dos dois.
    // deno-lint-ignore no-explicit-any
    await trackMetaPurchaseTodosPixels(adminFalso(store) as any, compra);
    assertEquals(envios.length, 2);
  });
});

Deno.test("Meta BM 2: sem o token, só o BM 1 recebe e nada do BM 2 é gravado", async () => {
  Deno.env.set("META_CAPI_ENABLED", "true");
  Deno.env.set("META_CAPI_ACCESS_TOKEN", "token-bm1");
  Deno.env.delete("META_CAPI_ACCESS_TOKEN_BM2");
  const store: Linha[] = [];
  await comFetchFalso(async (envios) => {
    // deno-lint-ignore no-explicit-any
    const r = await trackMetaPurchaseTodosPixels(adminFalso(store) as any, compra);
    assertEquals(envios.map((e) => e.pixel), [META_PIXEL_BM1.id]);
    assertEquals(store.map((x) => x.event_id), ["purchase_s1"]);
    assertEquals((r[1] as { skipped?: string }).skipped, "no_token");
  });
});

Deno.test("Meta BM 2: falha no BM 1 não impede o envio ao BM 2", async () => {
  Deno.env.set("META_CAPI_ENABLED", "true");
  Deno.env.delete("META_CAPI_ACCESS_TOKEN");
  Deno.env.set("META_CAPI_ACCESS_TOKEN_BM2", "token-bm2");
  const store: Linha[] = [];
  await comFetchFalso(async (envios) => {
    // deno-lint-ignore no-explicit-any
    await trackMetaPurchaseTodosPixels(adminFalso(store) as any, compra);
    assertEquals(envios.map((e) => e.pixel), [META_PIXEL_BM2.id]);
    assertEquals(store.find((x) => x.event_id === "purchase_s1")?.status, "failed");
  });
  Deno.env.set("META_CAPI_ACCESS_TOKEN", "token-bm1");
});

Deno.test("Meta: sem informar o pixel, continua indo só ao BM 1 (chamadas antigas)", async () => {
  Deno.env.set("META_CAPI_ENABLED", "true");
  Deno.env.set("META_CAPI_ACCESS_TOKEN", "token-bm1");
  Deno.env.set("META_CAPI_ACCESS_TOKEN_BM2", "token-bm2");
  const store: Linha[] = [];
  await comFetchFalso(async (envios) => {
    // deno-lint-ignore no-explicit-any
    await trackMetaPurchase(adminFalso(store) as any, compra);
    assertEquals(envios.map((e) => e.pixel), [META_PIXEL_BM1.id]);
  });
});

Deno.test("Meta: o Purchase leva o navegador da última sessão (client_user_agent)", async () => {
  Deno.env.set("META_CAPI_ENABLED", "true");
  Deno.env.set("META_CAPI_ACCESS_TOKEN", "token-bm1");
  Deno.env.delete("META_CAPI_ACCESS_TOKEN_BM2");
  const ua = "Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile";
  const base = adminFalso([]);
  // Mesma forma, mas user_sessions responde à cadeia usada por loadUserAgent.
  const admin = {
    ...base,
    from: (tabela: string) => tabela !== "user_sessions" ? base.from() : ({
      select: () => ({ eq: () => ({ not: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { user_agent: ua } }) }) }) }) }) }),
    }),
  };
  const corpos: Array<Record<string, unknown>> = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (_url: string | URL, init?: RequestInit) => {
    corpos.push(JSON.parse(String(init?.body ?? "{}")).data[0].user_data);
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  try {
    // deno-lint-ignore no-explicit-any
    await trackMetaPurchase(admin as any, compra);
    assertEquals(corpos[0].client_user_agent, ua);
    // Sem sessão gravada (ou erro na leitura), o envio segue sem o campo.
    // deno-lint-ignore no-explicit-any
    await trackMetaPurchase(adminFalso([]) as any, { ...compra, subscriptionId: "s2" });
    assertEquals(corpos[1].client_user_agent, undefined);
  } finally {
    globalThis.fetch = orig;
    Deno.env.set("META_CAPI_ACCESS_TOKEN_BM2", "token-bm2");
  }
});
