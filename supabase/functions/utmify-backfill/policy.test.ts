import { strict as assert } from "node:assert";
import { backfillAuthorized, backfillSkipReason, parseBackfillInput } from "./policy.ts";

const ORDER_A = "f50cfd06-ad93-4a84-bb69-08f45a5d6305";
const ORDER_B = "457d8f39-2729-4906-b2e5-b4c0070f6dd9";

Deno.test("backfill defaults to dry run, max 7 days", () => {
  assert.deepEqual(parseBackfillInput({}), { days: 7, dry_run: true });
  assert.deepEqual(parseBackfillInput({ days: 1, dry_run: false }), { days: 1, dry_run: false });
  for (const days of [0, 8, 1.5, "7", null]) assert.equal(parseBackfillInput({ days }), null);
  assert.equal(parseBackfillInput({ dry_run: null }), null);
  assert.equal(parseBackfillInput({ days: 8 }), null);
  assert.equal(parseBackfillInput({ dry_run: "false" }), null);
  assert.equal(parseBackfillInput({ unexpected: true }), null);
});
Deno.test("backfill accepts only an explicit list of unique order UUIDs", () => {
  assert.deepEqual(parseBackfillInput({ days: 2, dry_run: false, order_ids: [ORDER_A, ORDER_B] }),
    { days: 2, dry_run: false, order_ids: [ORDER_A, ORDER_B] });
  assert.deepEqual(parseBackfillInput({ order_ids: [ORDER_A.toUpperCase()] }),
    { days: 7, dry_run: true, order_ids: [ORDER_A] });
  for (const order_ids of [[], [ORDER_A, ORDER_A], ["not-a-uuid"], [null], "order", null]) {
    assert.equal(parseBackfillInput({ order_ids }), null);
  }
});
Deno.test("backfill excludes every previously sent order, even when explicitly requested", () => {
  const sent = new Set([ORDER_A]);
  assert.equal(backfillSkipReason(ORDER_A, sent), "skipped_duplicate");
  assert.equal(backfillSkipReason(ORDER_A, sent, new Set([ORDER_A])), "skipped_duplicate");
  assert.equal(backfillSkipReason(ORDER_B, sent), null);
});
Deno.test("backfill explicit IDs exclude every other unsent order", () => {
  const requested = new Set([ORDER_A]);
  assert.equal(backfillSkipReason(ORDER_A, new Set(), requested), null);
  assert.equal(backfillSkipReason(ORDER_B, new Set(), requested), "not_requested");
  assert.equal(backfillSkipReason(ORDER_B, new Set()), null);
});
Deno.test("service credential or verified admin only; ordinary user and forged claims denied", async () => {
  assert.equal(await backfillAuthorized("simulation-service", "simulation-service", async () => null, async () => false), true);
  assert.equal(await backfillAuthorized("simulation-user", "simulation-service", async () => "admin-user", async id => id === "admin-user"), true);
  assert.equal(await backfillAuthorized("simulation-user", "simulation-service", async () => "normal-user", async () => false), false);
  assert.equal(await backfillAuthorized("forged-role", "simulation-service", async () => null, async () => true), false);
  assert.equal(await backfillAuthorized("", "simulation-service", async () => "admin-user", async () => true), false);
});