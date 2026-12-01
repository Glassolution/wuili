export type BackfillInput = { days: number; dry_run: boolean; order_ids?: string[] };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseBackfillInput(value: unknown): BackfillInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !["days", "dry_run", "order_ids"].includes(key))) return null;
  const days = input.days === undefined ? 7 : input.days;
  const dry_run = input.dry_run === undefined ? true : input.dry_run;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 7 || typeof dry_run !== "boolean") return null;
  const rawOrderIds = input.order_ids;
  if (rawOrderIds !== undefined && (!Array.isArray(rawOrderIds) || rawOrderIds.length < 1 || rawOrderIds.length > 100
    || rawOrderIds.some(id => typeof id !== "string" || !UUID_PATTERN.test(id)))) return null;
  if (rawOrderIds === undefined) return { days, dry_run };
  const orderIds = (rawOrderIds as string[]).map(id => id.toLowerCase());
  if (new Set(orderIds).size !== orderIds.length) return null;
  return { days, dry_run, order_ids: orderIds };
}

export function backfillSkipReason(orderId: string, sentOrderIds: ReadonlySet<string>,
  requestedOrderIds?: ReadonlySet<string>): "skipped_duplicate" | "not_requested" | null {
  if (sentOrderIds.has(orderId)) return "skipped_duplicate";
  if (requestedOrderIds && !requestedOrderIds.has(orderId)) return "not_requested";
  return null;
}
export async function backfillAuthorized(token: string, serviceKey: string,
  getUser: () => Promise<string | null>, isAdmin: (userId: string) => Promise<boolean>) {
  if (!token) return false;
  // Timing-independent exact credential comparison; never trust JWT role claims alone.
  const encode = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", encode.encode(token)), crypto.subtle.digest("SHA-256", encode.encode(serviceKey))]);
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  if (serviceKey && difference === 0) return true;
  const userId = await getUser();
  return userId ? await isAdmin(userId) : false;
}