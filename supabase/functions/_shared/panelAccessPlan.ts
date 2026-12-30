import { readAccessPlan, type SubscriptionReadClient } from "./subscriptionAccess.ts";
export type PanelClient = SubscriptionReadClient & {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};
const PAID = new Set(["base", "go", "pro", "plus", "business"]);
const ROLES = ["admin", "moderator", "influencer"];
/** Preserve resource quotas for staff and for paid periods recognized by the database. */
export async function readPanelPlan(client: PanelClient, verifiedUserId: string): Promise<string> {
  const roles = await client.from("user_roles").select("role").eq("user_id", verifiedUserId).in("role", ROLES);
  if (roles.error) throw new Error("roles_read_failed");
  if (roles.data?.some((row: { role: string }) => ROLES.includes(row.role))) return "business";
  const plan = await readAccessPlan(client, verifiedUserId);
  if (PAID.has(String(plan).toLowerCase())) return plan;
  const permission = await client.rpc("usuario_tem_plano", { p_user: verifiedUserId });
  if (permission.error) throw new Error("access_read_failed");
  if (permission.data !== true) return "gratis";
  const subscriptions = await client.from("subscriptions")
    .select("id,plan,status,provider,current_period_end,past_due_em,updated_at").eq("user_id", verifiedUserId);
  const refunds = await client.from("refund_requests").select("subscription_id")
    .eq("user_id", verifiedUserId).eq("keep_access", false).in("status", ["processed", "approved", "refunded_by_mp"]);
  if (subscriptions.error || refunds.error) throw new Error("paid_period_read_failed");
  const refunded = new Set((refunds.data ?? []).map((row: { subscription_id: string }) => row.subscription_id));
  const now = Date.now();
  const rank: Record<string, number> = { base: 1, go: 1, pro: 2, plus: 2, business: 3 };
  const eligible = (subscriptions.data ?? []).filter((row: {
    id: string; plan: string; status: string; provider: string; current_period_end: string | null;
    past_due_em: string | null; updated_at: string;
  }) => {
    if (!PAID.has(row.plan) || row.provider === "sandbox" || refunded.has(row.id)) return false;
    if (["active", "paid", "approved", "trialing", "trial", "authorized", "pending_regularization"].includes(row.status)) return true;
    const end = Date.parse(row.current_period_end ?? "");
    if (["cancel_scheduled", "cancelled", "canceled", "expired"].includes(row.status)) return end > now || (row.status === "cancel_scheduled" && !row.current_period_end);
    return row.status === "past_due" && Number.isFinite(end) && Math.max(end, Date.parse(row.past_due_em ?? row.updated_at) + 3 * 86400000) > now;
  }).sort((a: { plan: string }, b: { plan: string }) => rank[b.plan] - rank[a.plan]);
  if (!eligible.length) throw new Error("paid_period_unavailable");
  return eligible[0].plan;
}