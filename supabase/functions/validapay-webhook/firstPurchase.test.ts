import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { hadEarlierPaidCharge } from "./firstPurchase.ts";
import { utmifyWebhookInput } from "../_shared/utmify.ts";
import { trackMetaPurchase, purchaseEventId } from "../_shared/metaCapi.ts";
import { trackTikTokEvent } from "../_shared/tiktokEvents.ts";

type Row = { id: string; subscription_id: string; processed: boolean; status: string; charge_id: string | null };
function eventsAdmin(rows: Row[], fail = false) {
  return { from: () => {
    const f: Record<string, unknown> = {}; const filters: Array<(r: Row) => boolean> = [];
    const q = {
      select: () => q,
      eq: (k: keyof Row, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: keyof Row, v: unknown) => (filters.push((r) => r[k] !== v), q),
      then: (res: (v: unknown) => unknown) => res(fail ? { data: null, error: { message: "x" } }
        : { data: rows.filter((r) => filters.every((fn) => fn(r))), error: null }),
    }; void f; return q;
  } };
}
const base = { selection: (wasActiveBefore: boolean) => utmifyWebhookInput({ subscriptionId: "s1", wasActiveBefore,
  cancelAtPeriodEnd: false, event: "subscription.activated", approvedAt: "2026-11-30T19:58:00Z", cycleNumber: 1, sendRenewals: false }) };

Deno.test("a) ativada antes pela MESMA cobrança → primeira compra", async () => {
  const admin = eventsAdmin([
    { id: "ev1", subscription_id: "vp1", processed: true, status: "PAID", charge_id: "cha_1" },
  ]);
  const earlier = await hadEarlierPaidCharge(admin, { validapaySubscriptionId: "vp1", currentEventId: "ev1", chargeId: "cha_1" });
  assertEquals(earlier, false);
  const n = base.selection(earlier !== false);
  assertEquals(n.triggerSource, "webhook_first_purchase");
  assertEquals(n.blockedReason, undefined);
});

Deno.test("b) cobrança anterior DIFERENTE → not_first_purchase", async () => {
  const admin = eventsAdmin([
    { id: "ev0", subscription_id: "vp1", processed: true, status: "PAID", charge_id: "cha_0" },
    { id: "ev1", subscription_id: "vp1", processed: true, status: "PAID", charge_id: "cha_1" },
  ]);
  const earlier = await hadEarlierPaidCharge(admin, { validapaySubscriptionId: "vp1", currentEventId: "ev1", chargeId: "cha_1" });
  assertEquals(earlier, true);
  assertEquals(base.selection(earlier !== false).blockedReason, "not_first_purchase");
});

Deno.test("leitura falha → null (fail-closed)", async () => {
  assertEquals(await hadEarlierPaidCharge(eventsAdmin([], true), { validapaySubscriptionId: "vp1", currentEventId: "ev1", chargeId: "c" }), null);
});

Deno.test("Meta: Purchase sai uma vez por assinatura (event_id fixo)", async () => {
  let sends = 0; const store: Array<{ event_id: string; status: string }> = [];
  const admin = { from: () => ({
    select: () => ({ eq: (_k: string, v: string) => ({ maybeSingle: async () => ({ data: store.find((r) => r.event_id === v) ?? null }) }) }),
    insert: async (r: { event_id: string }) => store.some((x) => x.event_id === r.event_id) ? { error: { code: "23505" } } : (store.push({ event_id: r.event_id, status: "pending" }), { error: null }),
    update: (u: { status?: string }) => ({ eq: async (_k: string, v: string) => { const r = store.find((x) => x.event_id === v); if (r && u.status) r.status = u.status; return {}; } }),
  }), auth: { admin: { getUserById: async () => ({ data: { user: { email: "a@b.c" } } }) } } };
  Deno.env.set("META_CAPI_ENABLED", "true"); Deno.env.set("META_CAPI_ACCESS_TOKEN", "t");
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => { sends++; return new Response("{}", { status: 200 }); }) as typeof fetch;
  try {
    // deno-lint-ignore no-explicit-any
    const a = admin as any; const i = { subscriptionId: "s1", userId: "u1", value: 39.9, plan: "base" };
    const r1 = await trackMetaPurchase(a, i); const r2 = await trackMetaPurchase(a, i);
    assertEquals(r1.eventId, purchaseEventId("s1"));
    assertEquals(r2.skipped, "duplicate"); assertEquals(sends, 1);
  } finally { globalThis.fetch = orig; }
});

Deno.test("TikTok: event_id repetido não envia de novo", async () => {
  let inserts = 0;
  const admin = { from: () => ({ insert: () => ({ select: () => ({ maybeSingle: async () =>
    (++inserts === 1 ? { data: { id: "r1" }, error: null } : { data: null, error: { code: "23505" } }) }) }),
    update: () => ({ eq: async () => ({}) }) }) };
  let sends = 0; const orig = globalThis.fetch;
  globalThis.fetch = (async () => { sends++; return new Response('{"code":0}', { status: 200 }); }) as typeof fetch;
  Deno.env.set("TIKTOK_EVENTS_API_TOKEN", "t");
  try {
    const input = { eventName: "Purchase", eventId: "purchase_s1", subscriptionId: "s1", value: 39.9, currency: "BRL", user: { userId: "u1" } };
    // deno-lint-ignore no-explicit-any
    await trackTikTokEvent(admin as any, input as any);
    // deno-lint-ignore no-explicit-any
    const r2 = await trackTikTokEvent(admin as any, input as any);
    assertEquals(r2.status, "duplicate"); assertEquals(sends, 1);
  } finally { globalThis.fetch = orig; }
});
