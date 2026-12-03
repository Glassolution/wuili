import { getSellerAccessToken } from "../../_shared/mlSellerToken.ts";
import { mlFetch } from "../../_shared/mlClient.ts";
import type { Db } from "./dados.ts";

export type ClienteEstadoMl = {
  getSellerAccessToken: typeof getSellerAccessToken;
  mlFetch: typeof mlFetch;
};

export type EstadoMl = {
  id: string;
  seller_id: number;
  status: string;
  sub_status: string[];
  tags?: string[];
  title?: string;
  price?: number;
  permalink?: string;
};

/** Only the seller's authenticated GET is evidence, never an optimistic PUT response. */
export async function lerEstadoMl(db: Db, userId: string, itemId: string,
  deps: Partial<ClienteEstadoMl> = {}): Promise<EstadoMl> {
  const token = await (deps.getSellerAccessToken ?? getSellerAccessToken)(db, userId);
  if (!token.ok || !token.mlUserId) throw new Error("Não consegui conferir sua conta no Mercado Livre.");
  const res = await (deps.mlFetch ?? mlFetch)(`https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}`, {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.id !== itemId || typeof body.status !== "string" ||
    !Array.isArray(body.sub_status) || body.sub_status.some((s: unknown) => typeof s !== "string")) {
    throw new Error("Não consegui conferir o anúncio no Mercado Livre.");
  }
  if (Number(body.seller_id) !== token.mlUserId) throw new Error("Esse anúncio não pertence à sua conta do Mercado Livre.");
  console.info("tilo GET", JSON.stringify({ userId, ml_item_id: body.id, seller_id: Number(body.seller_id), status: body.status,
    sub_status: body.sub_status, tags: Array.isArray(body.tags) ? body.tags.filter((t: unknown) => typeof t === "string") : null,
    price: typeof body.price === "number" ? body.price : null, horario: new Date().toISOString() }));
  return {
    id: body.id, seller_id: Number(body.seller_id), status: body.status, sub_status: body.sub_status,
    ...(Array.isArray(body.tags) ? { tags: body.tags.filter((t: unknown) => typeof t === "string") } : {}),
    ...(typeof body.title === "string" ? { title: body.title } : {}),
    ...(typeof body.price === "number" && Number.isFinite(body.price) ? { price: body.price } : {}),
    ...(typeof body.permalink === "string" ? { permalink: body.permalink } : {}),
  };
}

/** Do not infer the requested correction when ML provides only waiting_for_patch. */
export function pendenciaDoEstadoMl(item: EstadoMl): string | null {
  if (item.sub_status.includes("waiting_for_patch")) {
    return item.status === "under_review"
      ? "O Mercado Livre marcou o anúncio em revisão e aguardando correção, mas esta consulta não informa qual correção."
      : "O Mercado Livre marcou o anúncio como aguardando correção, mas esta consulta não informa qual correção.";
  }
  if (item.sub_status.some((s) => ["picture_download_pending", "picture_downloading", "pending_picture", "pictures_pending"].includes(s))) {
    return "O Mercado Livre ainda está processando as fotos do anúncio e precisa concluir isso antes de liberar alterações.";
  }
  if (item.status === "under_review") return "O Mercado Livre está revisando o anúncio e ainda não liberou alterações.";
  // paused_by_seller and other lifecycle/unknown markers are not evidence of review.
  // Tags describe listing features; never infer a requested correction from their presence.
  return null;
}

export async function sincronizarEstadoMl<T extends {
  id: string; status: string | null; title: string | null; price: number | null;
  permalink: string | null; paused_reason: string | null; updated_at?: string;
}>(db: Db, userId: string, anuncio: T, item: EstadoMl, pausaConfirmada = false): Promise<T> {
  const valores = {
    status: item.status,
    ...(item.title !== undefined ? { title: item.title } : {}),
    ...(item.price !== undefined ? { price: item.price } : {}),
    ...(item.permalink !== undefined ? { permalink: item.permalink } : {}),
    paused_reason: item.status === "paused" ? (pausaConfirmada ? "user_paused" : anuncio.paused_reason) : null,
  };
  if (Object.entries(valores).every(([k, v]) => (anuncio as Record<string, unknown>)[k] === v)) return anuncio;
  const { data, error } = await db.from("user_publications").update({
    ...valores, updated_at: new Date().toISOString(),
  }).eq("id", anuncio.id).eq("user_id", userId).select("*").maybeSingle();
  if (error || !data) throw new Error("Não consegui guardar a situação conferida no Mercado Livre.");
  return { ...anuncio, ...data } as T;
}