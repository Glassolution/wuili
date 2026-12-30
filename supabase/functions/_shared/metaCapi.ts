// Purchase pela API de Conversões da Meta, do servidor.
// Tokens: secrets META_CAPI_ACCESS_TOKEN (BM 1) e META_CAPI_ACCESS_TOKEN_BM2 (BM 2,
// opcional; ver META_PIXELS_CAPI). Envio real só com META_CAPI_ENABLED=true;
// sem isso grava status=disabled. Cada evento fica em public.meta_capi_events
// com event_id único (purchase_<subscription_id>), o mesmo do pixel do navegador.
// deno-lint-ignore-file no-explicit-any
// `any` aceito só para o client do Supabase (sem tipagem gerada no Deno).

export const META_PIXEL_ID = "1471185231740534";
const GRAPH = "https://graph.facebook.com/v21.0";

/*
  Pixels que recebem o Purchase pelo servidor. O token da API de Conversões é
  de cada pixel, por isso cada um tem o seu secret.
  - BM 1 (PX Velo 2): META_CAPI_ACCESS_TOKEN, obrigatório (sem ele grava failed).
  - BM 2 (PX Velo BM 2): META_CAPI_ACCESS_TOKEN_BM2, opcional: sem o secret o
    BM 2 é pulado sem gravar nada e segue recebendo só pelo navegador.
  O event_id enviado à Meta é o mesmo nos dois (purchase_<subscription_id>,
  igual ao do navegador). Na tabela meta_capi_events, que exige event_id único,
  a linha do BM 2 leva o sufixo ":bm2".
*/
export type MetaPixelCapi = { id: string; tokenEnv: string; rowSuffix: string; optional: boolean };
export const META_PIXEL_BM1: MetaPixelCapi = { id: META_PIXEL_ID, tokenEnv: "META_CAPI_ACCESS_TOKEN", rowSuffix: "", optional: false };
export const META_PIXEL_BM2: MetaPixelCapi = { id: "1055667737560092", tokenEnv: "META_CAPI_ACCESS_TOKEN_BM2", rowSuffix: ":bm2", optional: true };
export const META_PIXELS_CAPI: MetaPixelCapi[] = [META_PIXEL_BM1, META_PIXEL_BM2];
export const META_EVENT_SOURCE_URL = "https://www.velods.com.br/assinatura/confirmada";

export function purchaseEventId(subscriptionId: string) { return `purchase_${subscriptionId}`; }

export async function sha256(v: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Meta: só dígitos, com DDI, sem "+". */
export function normalizeMetaPhone(raw?: string | null): string | null {
  const d = String(raw ?? "").replace(/\D/g, "");
  if (d.length < 10) return null;
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

export type MetaUser = { userId: string; email?: string | null; phone?: string | null; fbc?: string | null; fbp?: string | null; fbclid?: string | null; capturedAt?: string | null; userAgent?: string | null };

/**
 * Navegador da pessoa (client_user_agent, que a Meta exige em evento de site).
 * O webhook vem do servidor da ValidaPay, então o navegador sai da sessão mais
 * recente em user_sessions, que o ActivityTracker grava para todo usuário logado
 * (inclusive em /checkout). Falha na leitura nunca impede o envio.
 */
export async function loadUserAgent(admin: any, userId: string): Promise<string | null> {
  try {
    const { data } = await admin.from("user_sessions").select("user_agent")
      .eq("user_id", userId).not("user_agent", "is", null)
      .order("last_seen_at", { ascending: false }).limit(1).maybeSingle();
    const ua = String(data?.user_agent ?? "").trim();
    return ua || null;
  } catch {
    return null;
  }
}

export async function loadMetaUser(admin: any, userId: string): Promise<MetaUser> {
  const { data } = await admin.from("profiles")
    .select("email,whatsapp,meta_fbc,meta_fbp,meta_fbclid,meta_click_captured_at")
    .eq("user_id", userId).maybeSingle();
  let email = data?.email ?? null;
  if (!email) { const { data: au } = await admin.auth.admin.getUserById(userId); email = au?.user?.email ?? null; }
  const userAgent = await loadUserAgent(admin, userId);
  return { userId, email, phone: data?.whatsapp ?? null, fbc: data?.meta_fbc ?? null, fbp: data?.meta_fbp ?? null, fbclid: data?.meta_fbclid ?? null, capturedAt: data?.meta_click_captured_at ?? null, userAgent };
}

export async function buildPurchaseBody(i: { eventId: string; value: number; plan: string; user: MetaUser; eventTime?: number; testEventCode?: string | null }) {
  const u = i.user;
  const user_data: Record<string, unknown> = { external_id: [await sha256(u.userId)] };
  if (u.email) user_data.em = [await sha256(u.email.trim().toLowerCase())];
  const ph = normalizeMetaPhone(u.phone);
  if (ph) user_data.ph = [await sha256(ph)];
  const fbc = u.fbc ?? (u.fbclid ? `fb.1.${u.capturedAt ? Date.parse(u.capturedAt) : Date.now()}.${u.fbclid}` : null);
  if (fbc) user_data.fbc = fbc;
  if (u.fbp) user_data.fbp = u.fbp;
  if (u.userAgent) user_data.client_user_agent = u.userAgent;
  const body: Record<string, unknown> = {
    data: [{
      event_name: "Purchase",
      event_time: i.eventTime ?? Math.floor(Date.now() / 1000),
      event_id: i.eventId,
      action_source: "website",
      event_source_url: META_EVENT_SOURCE_URL,
      user_data,
      custom_data: { value: Number(i.value), currency: "BRL", content_type: "product", content_ids: [`plano_${i.plan}`] },
    }],
  };
  if (i.testEventCode) body.test_event_code = i.testEventCode;
  return body;
}

type PurchaseInput = { subscriptionId: string; userId: string; value: number; plan: string; eventTime?: number; testEventCode?: string | null; eventIdOverride?: string };

/** Envia o Purchase a um pixel (o do BM 1 quando `pixel` não é informado). */
export async function trackMetaPurchase(admin: any, i: PurchaseInput & { pixel?: MetaPixelCapi }) {
  const pixel = i.pixel ?? META_PIXEL_BM1;
  const eventId = i.eventIdOverride ?? purchaseEventId(i.subscriptionId);
  const rowId = `${eventId}${pixel.rowSuffix}`;
  const token = Deno.env.get(pixel.tokenEnv);
  // Pixel opcional sem token: não está configurado, então nem registra.
  if (pixel.optional && !token) return { skipped: "no_token", eventId, pixel: pixel.id };
  const isTest = Boolean(i.testEventCode);
  const enabled = Deno.env.get("META_CAPI_ENABLED") === "true";
  const { data: existing } = await admin.from("meta_capi_events").select("id,status,attempts").eq("event_id", rowId).maybeSingle();
  if (existing && (existing.status === "sent" || existing.status === "test")) return { skipped: "duplicate", eventId, pixel: pixel.id };
  const row = { event_name: "Purchase", event_id: rowId, user_id: i.userId, subscription_id: i.subscriptionId, value: i.value, currency: "BRL", test_event_code: i.testEventCode ?? null };
  if (!existing) {
    const { error } = await admin.from("meta_capi_events").insert({ ...row, status: "disabled" });
    if (error) return { skipped: "insert_conflict", eventId, pixel: pixel.id };
  }
  if (!enabled && !isTest) return { skipped: "disabled", eventId, pixel: pixel.id };
  if (!token) {
    await admin.from("meta_capi_events").update({ status: "failed", response_body: "missing_token" }).eq("event_id", rowId);
    return { error: "missing_token", eventId, pixel: pixel.id };
  }
  const user = await loadMetaUser(admin, i.userId);
  const body = await buildPurchaseBody({ eventId, value: i.value, plan: i.plan, user, eventTime: i.eventTime, testEventCode: i.testEventCode });
  const res = await fetch(`${GRAPH}/${pixel.id}/events?access_token=${encodeURIComponent(token)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const text = (await res.text()).slice(0, 2000);
  await admin.from("meta_capi_events").update({
    status: res.ok ? (isTest ? "test" : "sent") : "failed",
    response_status: res.status, response_body: text,
    attempts: (existing?.attempts ?? 0) + 1, sent_at: res.ok ? new Date().toISOString() : null,
  }).eq("event_id", rowId);
  return { ok: res.ok, status: res.status, eventId, pixel: pixel.id, body: text };
}

/**
 * Envia o Purchase a todos os pixels da Velo. Uma falha num pixel não impede
 * o envio ao outro.
 */
export async function trackMetaPurchaseTodosPixels(admin: any, i: PurchaseInput) {
  return await Promise.all(META_PIXELS_CAPI.map((pixel) =>
    trackMetaPurchase(admin, { ...i, pixel }).catch((e) => ({ error: String(e), pixel: pixel.id }))
  ));
}
